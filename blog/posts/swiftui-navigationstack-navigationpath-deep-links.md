---
title: "SwiftUI NavigationStack Tutorial: Type-Safe Navigation with NavigationPath and Deep Links"
description: "Build programmatic SwiftUI navigation: NavigationStack, a Codable Route enum, a NavigationPath router, deep links with onOpenURL and state restoration."
date: 2026-12-12
published: 2026-12-12T12:43
tags: SwiftUI, iOS, Swift, Navigation, Deep Links
tldr: Model every screen as a case of a Hashable, Codable Route enum, push values with NavigationLink(value:), map them to views once with .navigationDestination(for: Route.self), and keep the stack in a NavigationPath (or [Route]) owned by a router. Deep links and state restoration then just set that path.
---

SwiftUI navigation becomes simple once you stop thinking in screens and start thinking in **data**. A `NavigationStack` shows one view per value in its path. Push a value and a screen appears; remove it and the screen goes away. Deep links, "pop to root" and restoring where the user left off are all the same move: set the path. This guide builds that setup step by step for **iOS 17 / macOS 14 and later** (`NavigationStack` and `NavigationPath` themselves need iOS 16 / macOS 13; the router below uses `@Observable`, which needs iOS 17).

![A navigation stack drawn as cards: the path array holds book 42 and author Le Guin, and each value becomes one pushed screen above the root list](stack-path.svg "Figure 1. The path is the source of truth: each value in it is one screen on the stack.")

## NavigationStack in 30 seconds

| API | What it does | Availability |
|---|---|---|
| `NavigationStack { }` | Container that pushes and pops views | iOS 16+, macOS 13+ |
| `NavigationStack(path:root:)` | Same, with the stack bound to your state | iOS 16+, macOS 13+ |
| `NavigationLink(value:)` | Appends a value to the path when tapped | iOS 16+, macOS 13+ |
| `.navigationDestination(for:destination:)` | Turns a value of a type into a view | iOS 16+, macOS 13+ |
| `NavigationPath` | Type-erased path that can hold mixed `Hashable` values | iOS 16+, macOS 13+ |
| `NavigationPath.CodableRepresentation` | Serializable form of a path for saving | iOS 16+, macOS 13+ |
| `.navigationDestination(item:destination:)` | Pushes a view while an optional binding is non-nil | iOS 17+, macOS 14+ |

The old `NavigationView` and `NavigationLink(destination:isActive:)` are deprecated. If you are still using them, the pattern below replaces both.

## Step 1: describe every screen as a Route

Instead of letting each `NavigationLink` build its destination view, describe *where* to go with a plain value. An enum is ideal: the compiler checks every case, and making it `Codable` lets you save and restore the stack later.

```swift Route.swift
import Foundation

enum Route: Hashable, Codable {
    case book(id: Int)
    case author(name: String)
    case settings
}

struct Book: Identifiable, Hashable {
    let id: Int
    let title: String
    let author: String
}

enum Catalog {
    static let books: [Book] = [
        Book(id: 42, title: "The Left Hand of Darkness", author: "Ursula K. Le Guin"),
        Book(id: 7, title: "Kindred", author: "Octavia E. Butler"),
        Book(id: 19, title: "Solaris", author: "Stanisław Lem")
    ]

    static func book(id: Int) -> Book? {
        books.first { $0.id == id }
    }
}
```

Store **identifiers**, not whole model objects, in the route. A small `Int` or `String` is cheap to hash, encodes cleanly and stays valid if the model is refreshed from a server.

## Step 2: a router that owns the path

One object owns the navigation state so any view, a push notification handler or a URL can change it. `NavigationPath` holds values of any `Hashable` type; if your app only ever pushes `Route`, a plain `[Route]` works too (see the table further down).

```swift Router.swift
import SwiftUI
import Observation

@Observable
final class Router {
    var path = NavigationPath()

    func push(_ route: Route) {
        path.append(route)
    }

    func pop() {
        guard !path.isEmpty else { return }
        path.removeLast()
    }

    func popToRoot() {
        path.removeLast(path.count)
    }

    // MARK: Deep links: readinglist://book/42, readinglist://author/Le%20Guin, readinglist://settings
    func handle(_ url: URL) {
        guard url.scheme == "readinglist", let host = url.host() else { return }
        let parts = url.pathComponents.filter { $0 != "/" }

        var newPath = NavigationPath()
        switch host {
        case "book":
            guard let first = parts.first, let id = Int(first) else { return }
            newPath.append(Route.book(id: id))
        case "author":
            guard let name = parts.first else { return }
            newPath.append(Route.author(name: name))
        case "settings":
            newPath.append(Route.settings)
        default:
            return
        }
        path = newPath   // replace the whole stack in one assignment
    }

    // MARK: State restoration
    func encoded() -> Data? {
        guard let representation = path.codable else { return nil }
        return try? JSONEncoder().encode(representation)
    }

    func restore(from data: Data) {
        guard let representation = try? JSONDecoder().decode(
            NavigationPath.CodableRepresentation.self, from: data
        ) else { return }
        path = NavigationPath(representation)
    }
}
```

`url.pathComponents` already decodes percent escapes, so `Le%20Guin` arrives as `Le Guin`. Assigning a brand new path, rather than appending, means a deep link always lands on a predictable stack no matter where the user was.

## Step 3: bind the stack and register destinations once

The root view creates the router with `@State`, binds the stack to `router.path`, and declares a single `.navigationDestination(for: Route.self)` that maps every case to a view. Links anywhere below only need a value.

```swift ContentView.swift
import SwiftUI

struct ContentView: View {
    @State private var router = Router()

    var body: some View {
        NavigationStack(path: $router.path) {
            List(Catalog.books) { book in
                NavigationLink(value: Route.book(id: book.id)) {
                    VStack(alignment: .leading) {
                        Text(book.title).font(.headline)
                        Text(book.author).foregroundStyle(.secondary)
                    }
                }
            }
            .navigationTitle("Reading list")
            .toolbar {
                Button("Settings", systemImage: "gear") {
                    router.push(.settings)
                }
            }
            .navigationDestination(for: Route.self) { route in
                switch route {
                case .book(let id):
                    BookDetailView(bookID: id)
                case .author(let name):
                    AuthorView(name: name)
                case .settings:
                    Text("Settings")
                }
            }
        }
        .environment(router)
    }
}

struct BookDetailView: View {
    @Environment(Router.self) private var router
    let bookID: Int

    var body: some View {
        if let book = Catalog.book(id: bookID) {
            List {
                Text(book.title).font(.title2.bold())
                NavigationLink("More by \(book.author)", value: Route.author(name: book.author))
                Button("Back to list") { router.popToRoot() }
            }
            .navigationTitle("Book")
        } else {
            ContentUnavailableView("Book not found", systemImage: "book.closed")
        }
    }
}

struct AuthorView: View {
    let name: String

    var body: some View {
        List(Catalog.books.filter { $0.author == name }) { book in
            NavigationLink(book.title, value: Route.book(id: book.id))
        }
        .navigationTitle(name)
    }
}
```

Notice that `BookDetailView` never builds `AuthorView` directly. It pushes `Route.author(...)`, and the single destination switch decides what to show. Adding a screen means one new enum case and one new `case` in the switch; the compiler tells you if you forget the second.

`.navigationDestination` sits on the `List`, not inside a row. Apple's documentation warns against placing it inside lazy containers such as `List` or `LazyVStack`, because rows that are not on screen are not loaded, so the destination may not be registered when the value is pushed.

![Phone mockup of the book detail screen: a back button labelled Reading list, the title The Left Hand of Darkness, a link More by Ursula K. Le Guin and a Back to list button](detail-mockup.svg "Figure 2. The detail screen from the example, pushed by NavigationLink(value: Route.book(id: 42)).")

## Step 4: deep links with onOpenURL

Register a URL scheme (target > Info > URL Types, identifier anything, scheme `readinglist`), then forward incoming URLs to the router. Because the router simply replaces the path, a link opened from Safari, a widget or a notification all behave the same way.

```swift ReadingListApp.swift
import SwiftUI

@main
struct ReadingListApp: App {
    var body: some Scene {
        WindowGroup {
            RootView()
        }
    }
}

struct RootView: View {
    @State private var router = Router()
    @SceneStorage("navigationPath") private var savedPath: Data?

    var body: some View {
        NavigationStack(path: $router.path) {
            BookListView()
                .navigationDestination(for: Route.self) { route in
                    switch route {
                    case .book(let id): BookDetailView(bookID: id)
                    case .author(let name): AuthorView(name: name)
                    case .settings: Text("Settings")
                    }
                }
        }
        .environment(router)
        .onOpenURL { url in
            router.handle(url)
        }
        .task {
            if let savedPath { router.restore(from: savedPath) }
        }
        .onChange(of: router.path) {
            savedPath = router.encoded()
        }
    }
}

struct BookListView: View {
    var body: some View {
        List(Catalog.books) { book in
            NavigationLink(book.title, value: Route.book(id: book.id))
        }
        .navigationTitle("Reading list")
    }
}
```

`RootView` is the production version of `ContentView` from step 3: same stack, plus deep links and restoration. Test a link in the Simulator without writing any UI:

```bash terminal
xcrun simctl openurl booted "readinglist://author/Ursula%20K.%20Le%20Guin"
```

For links on your real domain (`https://example.com/book/42`) use Universal Links instead of a custom scheme; they arrive in the same `onOpenURL` closure, so `handle(_:)` only needs to accept the `https` scheme and your host as well.

![Flowchart: a URL enters onOpenURL, Router.handle parses scheme, host and path, builds a new NavigationPath, assigns it, and NavigationStack renders the screens; invalid URLs are ignored](deep-link-flow.svg "Figure 3. A deep link is just a function from URL to path.")

## Step 5: save and restore the stack

The `.task` and `.onChange` lines in `RootView` already do it. Whenever the path changes, `path.codable` produces a `CodableRepresentation`, which is encoded to JSON and kept in `@SceneStorage`, so each window on iPad or Mac restores its own stack. Two conditions apply:

1. Every value in the path must be `Codable`. If anything else is pushed, `codable` is `nil` and nothing is saved, which is why `Route` conforms to `Codable`.
2. Keep restored data defensive. A saved `Route.book(id: 99)` may point to a book that no longer exists, so the detail view shows `ContentUnavailableView` instead of crashing.

The zero-parameter `onChange(of:)` closure used here is the iOS 17 form; the single-parameter version from iOS 14 is deprecated.

## NavigationPath or a typed array?

| | `[Route]` | `NavigationPath` |
|---|---|---|
| Value types allowed | One (`Route`) | Any mix of `Hashable` types |
| Read the stack's contents | Yes, it is a normal array | No, only `count` and `isEmpty` |
| Save and restore | Encode the array directly | `path.codable` (all values `Codable`) |
| Insert or reorder in the middle | Yes | No, append and remove from the end only |
| Best for | Apps with one route enum | Modules that push their own types |

If one `Route` enum covers your app, `@State var path: [Route] = []` with `NavigationStack(path: $path)` is the simpler choice and lets you inspect the stack (for example, "is the settings screen already open?"). Reach for `NavigationPath` when feature modules each define their own route types.

## Common mistakes

- **Mixing value links with view links.** A `NavigationLink(destination:)` push is not represented in your path, so setting the path later can leave the stack in an unexpected state. In a path-driven stack, use `NavigationLink(value:)` everywhere.
- **Pushing a type with no destination.** If a value is appended and no `.navigationDestination(for:)` matches its type, nothing is pushed and Xcode logs a warning. Register destinations on the stack's root, not on a screen that may not be on the stack yet.
- **Nesting NavigationStacks.** A child view that wraps itself in another `NavigationStack` creates a second stack with its own path, which breaks back navigation and deep links. Only the root (and each sheet or tab root) gets a stack.
- **Declaring the same destination type twice.** Two `.navigationDestination(for: Route.self)` modifiers in one stack make it unclear which one wins. Keep one switch per type.
- **Creating the router inside a child view.** A `Router()` made in a view that is re-created loses the path. Own it once with `@State` at the root and pass it with `.environment(_:)`.
- **Putting whole objects in routes.** Routes holding large or reference-type models are slow to hash and cannot be restored. Store an id and look the model up.

## FAQ

### What is the difference between NavigationStack and NavigationView?
NavigationStack, introduced in iOS 16, replaces the deprecated NavigationView. It can be bound to a path of data values, which makes programmatic navigation, deep linking and state restoration possible without the isActive and tag bindings NavigationView needed.

### How do I pop to the root view in SwiftUI?
Bind the stack to a path and empty it. With a NavigationPath call path.removeLast(path.count), or assign a new NavigationPath(); with a typed array call path.removeAll(). SwiftUI animates back to the root view.

### Should I use NavigationPath or an array of routes?
Use a typed array such as [Route] when one enum describes every screen, because you can read, insert and encode it directly. Use NavigationPath when different modules push different Hashable types, accepting that you can only append, remove from the end and check the count.

### How do I handle deep links with NavigationStack?
Add .onOpenURL to a view in your scene, parse the URL into one or more route values, and assign a new path to the stack. Register a custom URL scheme in the target's URL Types, or set up Universal Links for https URLs on your domain.
