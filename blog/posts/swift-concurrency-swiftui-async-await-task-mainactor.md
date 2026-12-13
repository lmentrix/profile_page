---
title: "Swift Concurrency in SwiftUI: async/await, the .task Modifier and @MainActor Explained"
description: "Load data in SwiftUI the modern way: async/await, .task(id:) with automatic cancellation, a @MainActor view model, actors and @concurrent in Swift 6.2."
date: 2026-12-12
published: 2026-12-12T20:47
tags: SwiftUI, Swift, Concurrency, async/await, iOS
tldr: Start async work from a view with .task (or .task(id:) to restart it when a value changes), keep UI state in a @MainActor @Observable model, and await network calls there. SwiftUI cancels the task when the view disappears, and CPU-heavy work goes to a @concurrent function so the main actor stays free.
---

Most SwiftUI concurrency questions come down to three things: **where async work starts** (`.task`), **where its results land** (the main actor), and **where slow work runs** (anywhere but the main actor). Get those three right and you rarely need `DispatchQueue`, completion handlers or manual cancellation flags again. This guide builds a small search screen that covers all three, for **iOS 17 / macOS 14 and later, built with Xcode 26 and Swift 6.2**. `async/await` and `.task` themselves work back to iOS 15; `@Observable` needs iOS 17, and `@concurrent` and default actor isolation need the Swift 6.2 compiler.

![Timeline of a view's .task: the task starts when the view appears, suspends at each await, restarts when its id changes, and is cancelled when the view disappears](task-lifecycle.svg "Figure 1. The lifetime of a .task(id:) is tied to the view and to its id.")

## The short version

| Tool | Use it for | Runs on | Cancelled when |
|---|---|---|---|
| `.task { }` | Loading data when a view appears | The view's actor (main) | The view disappears |
| `.task(id:) { }` | Reloading when a value changes (search text, selection) | Main | The id changes or the view disappears |
| `.refreshable { }` | Pull to refresh | Main | The refresh gesture ends with the view |
| `Task { }` in a button | One-off work from a synchronous action | Inherits the caller's actor | Only if you cancel it |
| `actor` | Shared mutable state used from many tasks | Its own serial executor | n/a |
| `@concurrent func` | CPU-heavy work (decoding, image processing) | The global concurrent pool | When its parent task is |

`View` is `@MainActor` (since the Xcode 16 SDK), so the closures you write in `.task`, `.refreshable` and button actions run on the main actor. That is what you want: `await` **suspends** without blocking the main thread, and when the awaited call returns you are back on the main actor, safe to update state.

## Step 1: a service that does the network work

The service is a plain value type with an `async throws` method. `URLSession.data(from:)` (iOS 15+) suspends while the request is in flight and throws `CancellationError` or `URLError(.cancelled)` if the surrounding task is cancelled.

```swift QuoteService.swift
import Foundation

nonisolated struct Quote: Decodable, Identifiable, Sendable {
    let id: Int
    let text: String
    let author: String
}

nonisolated struct QuoteService: Sendable {
    var baseURL = URL(string: "https://api.example.com")!

    func search(_ term: String) async throws -> [Quote] {
        var components = URLComponents(
            url: baseURL.appending(path: "quotes"),
            resolvingAgainstBaseURL: false
        )!
        components.queryItems = [URLQueryItem(name: "q", value: term)]

        let (data, response) = try await URLSession.shared.data(from: components.url!)
        guard let http = response as? HTTPURLResponse,
              (200..<300).contains(http.statusCode) else {
            throw URLError(.badServerResponse)
        }
        return try await decode(data)
    }

    // Swift 6.2: always runs on the concurrent pool, never on the caller's actor.
    @concurrent
    private func decode(_ data: Data) async throws -> [Quote] {
        try JSONDecoder().decode([Quote].self, from: data)
    }
}
```

Two details matter here. First, `nonisolated` on the types: new Xcode 26 projects set **Default Actor Isolation** to `MainActor`, which would make `Quote`'s `Decodable` conformance main-actor-only and stop you decoding it in the background. Marking the model and service `nonisolated` opts them out, and it is harmless in projects that use the old default. Second, `@concurrent` guarantees the JSON decoding leaves the main actor. With Swift 6.2's "approachable concurrency" settings, a plain `nonisolated async` function runs on the **caller's** actor, so without `@concurrent` a large decode started from the UI would run on the main thread.

## Step 2: a @MainActor model that owns the UI state

The model holds everything the screen shows. Marking it `@MainActor` means every property write happens on the main actor, so the compiler stops you from updating UI state from a background thread.

```swift QuoteSearchModel.swift
import Foundation
import Observation

@MainActor
@Observable
final class QuoteSearchModel {
    enum Phase {
        case idle
        case loading
        case loaded([Quote])
        case failed(String)
    }

    var query = ""
    private(set) var phase: Phase = .idle
    private let service: QuoteService

    init(service: QuoteService = QuoteService()) {
        self.service = service
    }

    func search(debounce: Bool = true) async {
        let term = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !term.isEmpty else {
            phase = .idle
            return
        }

        if debounce {
            // Throws CancellationError if the user keeps typing (the task's id changed).
            do { try await Task.sleep(for: .milliseconds(300)) } catch { return }
        }

        phase = .loading
        do {
            let quotes = try await service.search(term)
            phase = .loaded(quotes)
        } catch is CancellationError {
            // A newer search replaced this one; leave the state to it.
        } catch let error as URLError where error.code == .cancelled {
            // URLSession reports cancellation as URLError.cancelled.
        } catch {
            phase = .failed(error.localizedDescription)
        }
    }
}
```

The debounce costs nothing extra: `Task.sleep(for:)` (iOS 16+) throws as soon as the task is cancelled, so a keystroke that restarts the task also ends the previous sleep. Treating cancellation as "do nothing" is important. Showing an error for a request the user abandoned is the most common bug in async SwiftUI code.

## Step 3: start the work from the view with .task(id:)

`.task(id:)` runs its closure when the view appears and again every time the `id` value changes, cancelling the previous run first. That makes search-as-you-type a one-liner.

```swift QuoteSearchView.swift
import SwiftUI

struct QuoteSearchView: View {
    @State private var model = QuoteSearchModel()

    var body: some View {
        NavigationStack {
            content
                .navigationTitle("Quotes")
                .searchable(text: $model.query, prompt: "Search quotes")
                .task(id: model.query) {
                    await model.search()
                }
                .refreshable {
                    await model.search(debounce: false)
                }
        }
    }

    @ViewBuilder
    private var content: some View {
        switch model.phase {
        case .idle:
            ContentUnavailableView("Search quotes", systemImage: "text.quote")
        case .loading:
            ProgressView("Searching…")
        case .loaded(let quotes) where quotes.isEmpty:
            ContentUnavailableView.search(text: model.query)
        case .loaded(let quotes):
            List(quotes) { quote in
                VStack(alignment: .leading, spacing: 4) {
                    Text(quote.text)
                    Text(quote.author)
                        .font(.caption)
                        .foregroundStyle(.secondary)
                }
            }
        case .failed(let message):
            ContentUnavailableView(
                "Couldn't load quotes",
                systemImage: "wifi.exclamationmark",
                description: Text(message)
            )
        }
    }
}

#Preview {
    QuoteSearchView()
}
```

Apple's documentation describes the lifecycle precisely: if the task has not finished when the view disappears, SwiftUI cancels it; if the `id` changes, SwiftUI cancels and restarts it. In current SDKs the task is created with `Task.immediate`, so the closure starts synchronously and only leaves the current call stack at its first `await`. You never store the task or call `cancel()` yourself.

![Phone mockup of the quote search screen: a search field containing "ursula", a list of three quotes with authors, and a caption noting the task restarts on every keystroke](search-mockup.svg "Figure 2. The finished search screen. Each keystroke changes the id, cancelling the old request.")

## Step 4: share mutable state with an actor

When several tasks touch the same mutable state, such as a cache of thumbnails fetched by many list rows, put that state in an `actor`. Only one task at a time runs code inside it, so there are no data races and no locks.

```swift ThumbnailCache.swift
import Foundation

actor ThumbnailCache {
    static let shared = ThumbnailCache()

    private var cache: [URL: Data] = [:]
    private var inFlight: [URL: Task<Data, Error>] = [:]

    func data(for url: URL) async throws -> Data {
        if let cached = cache[url] { return cached }

        // Another row already asked for this URL: wait for the same download.
        if let running = inFlight[url] { return try await running.value }

        let task = Task {
            let (data, _) = try await URLSession.shared.data(from: url)
            return data
        }
        inFlight[url] = task
        defer { inFlight[url] = nil }

        let data = try await task.value
        cache[url] = data
        return data
    }
}
```

Actors are **re-entrant**: while one call is suspended at `await task.value`, another call can enter. That is why the code records the in-flight task *before* awaiting. If it checked the cache, awaited the download and only then wrote to the cache, two rows asking for the same URL would both start a download. From a row you call it with `.task { thumbnail = try? await ThumbnailCache.shared.data(for: url) }`.

![Diagram of three lanes: the main actor runs the view, model and .task; an actor lane serialises cache access; the concurrent pool runs the @concurrent decode; arrows show each await hopping between lanes and back](actor-hops.svg "Figure 3. Each await can hop to another executor; results always come back to the main actor before touching UI state.")

## Step 5: turn on the Swift 6.2 settings deliberately

In Xcode, new projects already use **Default Actor Isolation = MainActor** and **Approachable Concurrency = Yes** in Build Settings. For a Swift package you opt in with the matching settings (requires `swift-tools-version: 6.2`):

```swift Package.swift
// swift-tools-version: 6.2
import PackageDescription

let package = Package(
    name: "QuoteKit",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [
        .library(name: "QuoteKit", targets: ["QuoteKit"])
    ],
    targets: [
        .target(
            name: "QuoteKit",
            swiftSettings: [
                .defaultIsolation(MainActor.self),
                .enableUpcomingFeature("NonisolatedNonsendingByDefault"),
                .enableUpcomingFeature("InferIsolatedConformances")
            ]
        )
    ]
)
```

With default `MainActor` isolation, every declaration without an explicit annotation is main-actor-isolated. That suits an app target, where most code is UI code, and removes most `@MainActor` annotations. Library and networking code should opt out with `nonisolated`, as `QuoteService` does above. If you keep the old defaults instead, everything in this guide still works; you simply write `@MainActor` on the model yourself, as Step 2 already does.

## Task, Task.detached or .task?

| You want to… | Use | Why |
|---|---|---|
| Load data for a screen | `.task` / `.task(id:)` | Cancelled automatically with the view |
| Run async code from a button | `Task { await model.save() }` | Inherits the main actor; finishes even if the view goes away |
| Run code with no actor and no inherited priority | `Task.detached` | Rarely needed; prefer a `@concurrent` function |
| Run several requests in parallel | `async let` or `withThrowingTaskGroup` | Child tasks are cancelled with the parent |
| Do heavy CPU work | A `@concurrent` function | Leaves the main actor and keeps structured cancellation |

## Common mistakes

- **Starting work in `.onAppear { Task { … } }`.** That task is not tied to the view, so it keeps running after the user leaves and can write stale results. Use `.task`, which does the same thing with cancellation built in.
- **Reporting cancellation as an error.** Fast typing or leaving a screen cancels requests by design. Catch `CancellationError` and `URLError(.cancelled)` and ignore them, as the model above does.
- **Assuming `async` means "background".** An `async` function runs wherever its isolation says. A `@MainActor` method, or a `nonisolated` one under Swift 6.2's defaults, runs heavy synchronous code on the main thread. Mark CPU-heavy functions `@concurrent`.
- **Using `DispatchQueue.main.async` to update state.** Inside a `@MainActor` model you are already on the main actor after every `await`. Mixing GCD back in hides isolation from the compiler and reintroduces races.
- **Keeping state across an `await` in an actor.** Values read before a suspension may be stale afterwards because of re-entrancy. Re-check, or record intent first (the in-flight dictionary pattern).
- **Using `Task.detached` to "fix" warnings.** It drops priority, task-local values and cancellation from the parent. Isolation warnings are better fixed with `nonisolated`, `Sendable` types or `@concurrent`.

## FAQ

### Does the SwiftUI .task modifier run on the main thread?
The closure you pass to .task inherits the isolation of the view, and SwiftUI views are main-actor-isolated, so the closure starts on the main actor. Each await suspends instead of blocking, so network calls do not freeze the UI, but long synchronous work inside the closure does. Move that work into a @concurrent function.

### When does SwiftUI cancel a .task?
SwiftUI cancels the task if the view disappears before the closure finishes. With .task(id:), it also cancels and restarts the task whenever the id value changes. Cancellation is cooperative: Task.sleep and URLSession throw when cancelled, and your own loops should check Task.isCancelled or call try Task.checkCancellation().

### What is the difference between .task and Task { } in SwiftUI?
.task is a view modifier whose task lives exactly as long as the view and is cancelled automatically. Task { } creates an unstructured task that runs until it finishes or you cancel it yourself. Use .task for loading a screen's data and Task { } for actions triggered by the user, such as saving from a button.

### Do I still need @MainActor on my view model in Swift 6.2?
Not if the target's default actor isolation is MainActor, which is the setting for new Xcode 26 projects, because unannotated classes are already main-actor-isolated. Writing @MainActor explicitly is still fine and keeps the model correct if the code moves to a target or package that uses the nonisolated default.
