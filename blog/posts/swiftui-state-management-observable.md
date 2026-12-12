---
title: "SwiftUI State Management: @State vs @Binding vs @Observable vs @Environment"
description: "When to use @State, @Binding, @Observable, @Bindable and @Environment in SwiftUI (iOS 17+): a decision chart, a full example app and a migration table."
date: 2026-12-11
tags: SwiftUI, iOS, Swift, Observation
tldr: Ask who owns the data. A view's own simple value is @State; a child that edits a parent's value takes a @Binding; shared model data is an @Observable class, owned once with @State, passed down as a plain property, edited through @Bindable, and shared app-wide with .environment(_:) and @Environment(Type.self).
---

Most SwiftUI state bugs come from one question asked too late: **who owns this piece of data?** Once you know the owner, the property wrapper almost picks itself. This guide covers the modern Observation tools (iOS 17, macOS 14 and later) and ends with a migration table for code still using `ObservableObject`.

![A decision chart: is the data a simple value owned by this view (State), owned by a parent and edited here (Binding), a shared model (an Observable class held in State), needed for editing (Bindable) or needed deep in the tree (Environment)](state-decision.svg "Figure 1. Pick the property wrapper by asking who owns the data.")

## The five tools at a glance

| You have… | Use | Owns the data? |
|---|---|---|
| A simple value only this view cares about | `@State` | Yes |
| A value owned by a parent that this view edits | `@Binding` | No |
| A model class shared by several views | `@Observable` class, kept in `@State` by its owner | Owner: yes |
| An `@Observable` object you need `$` bindings into | `@Bindable` | No |
| A model many distant views need | `.environment(_:)` + `@Environment(Type.self)` | No |

## @State: data that belongs to this view

`@State` gives a view storage that survives re-renders. SwiftUI keeps the value outside the struct, so it is not reset each time `body` runs. Mark it `private`: if anything outside can set it, it is not really this view's state.

```swift CounterView.swift
import SwiftUI

struct CounterView: View {
    @State private var count = 0

    var body: some View {
        Button("Tapped \(count) times") {
            count += 1
        }
        .buttonStyle(.borderedProminent)
    }
}
```

Use it for toggles, text-field drafts, selected tabs, sheet flags: small value types that live and die with the view.

## @Binding: edit a value someone else owns

A child view that needs to **change** its parent's state receives a `@Binding`. The parent passes `$value`, and both read and write the same storage. No copy, no callback.

```swift SettingsView.swift
struct SettingsView: View {
    @State private var notificationsOn = true

    var body: some View {
        Form {
            SettingRow(title: "Notifications", isOn: $notificationsOn)
            Text(notificationsOn ? "You'll get reminders" : "Reminders are off")
        }
    }
}

struct SettingRow: View {
    let title: String
    @Binding var isOn: Bool          // not private: the parent supplies it

    var body: some View {
        Toggle(title, isOn: $isOn)
    }
}
```

If the child only **reads** the value, pass a plain `let` instead. A binding signals "I will write to this".

## @Observable: shared model data

When several views share data with real behaviour (a list of books, a user session, a cart) use a class marked with the `@Observable` macro. Every stored property is tracked automatically; there is no `@Published`.

```swift Library.swift
import Observation

@Observable
final class Library {
    var books: [Book] = []
    var filter = ""

    var visibleBooks: [Book] {
        filter.isEmpty ? books : books.filter { $0.title.localizedCaseInsensitiveContains(filter) }
    }

    func add(_ title: String) {
        books.append(Book(title: title))
    }
}

@Observable
final class Book: Identifiable {
    let id = UUID()
    var title: String
    var isRead = false

    init(title: String) { self.title = title }
}
```

Two rules make it work:

1. **Exactly one view owns the object, with `@State`.** That keeps the same instance alive for the view's lifetime.
2. **Every other view receives it as a plain property.** No wrapper needed: SwiftUI notices which properties a view's `body` reads and re-renders only those views when those properties change.

That second point is the big upgrade over `ObservableObject`. A row that reads only `book.title` is not re-rendered when `book.isRead` changes elsewhere.

![Ownership diagram: the app owns the Library with @State and injects it into the environment; ListView reads it with @Environment; BookRow receives a Book as a plain property; EditView uses @Bindable to get bindings](state-flow.svg "Figure 2. One owner, many readers. Arrows show how the same Library instance reaches each view.")

## @Bindable: bindings into an observable object

Controls like `TextField` and `Toggle` need a `Binding`. To get `$book.title` from an `@Observable` object you didn't create, mark it `@Bindable`.

```swift EditBookView.swift
struct EditBookView: View {
    @Bindable var book: Book

    var body: some View {
        Form {
            TextField("Title", text: $book.title)
            Toggle("Finished", isOn: $book.isRead)
        }
        .navigationTitle("Edit")
    }
}
```

You can also create one inline when the object arrives some other way, for example from the environment:

```swift
var body: some View {
    @Bindable var library = library
    TextField("Search", text: $library.filter)
}
```

## @Environment: share without threading through every init

Passing a model through five initializers just so the sixth view can read it is noise. Put it in the environment once, near the top, and read it by type wherever it's needed.

```swift ReadingListApp.swift
@main
struct ReadingListApp: App {
    @State private var library = Library()   // the single owner

    var body: some Scene {
        WindowGroup {
            NavigationStack {
                ListView()
            }
            .environment(library)
        }
    }
}
```

```swift ListView.swift
struct ListView: View {
    @Environment(Library.self) private var library
    @State private var newTitle = ""

    var body: some View {
        @Bindable var library = library

        List {
            Section {
                HStack {
                    TextField("Add a book", text: $newTitle)
                    Button("Add") {
                        library.add(newTitle)
                        newTitle = ""
                    }
                    .disabled(newTitle.isEmpty)
                }
            }
            ForEach(library.visibleBooks) { book in
                NavigationLink {
                    EditBookView(book: book)
                } label: {
                    BookRow(book: book)
                }
            }
        }
        .searchable(text: $library.filter)
        .navigationTitle("Reading list")
    }
}

struct BookRow: View {
    let book: Book   // plain property: still updates when book.title or book.isRead changes

    var body: some View {
        Label(book.title, systemImage: book.isRead ? "checkmark.circle.fill" : "book")
    }
}
```

`@Environment(Library.self)` crashes at runtime if no ancestor injected a `Library`. Declare it as `Library?` when the object is genuinely optional, and remember to add `.environment(...)` in your `#Preview` too.

![Phone screenshot mockup of the Reading list app: a search field, an add-book row, and three books, one marked as finished](reading-list.svg "Figure 3. The finished example: every wrapper above working together in one small app.")

## Migrating from ObservableObject

Code written before iOS 17 uses the Combine-based `ObservableObject`. The mapping is mechanical:

| Before (ObservableObject) | After (Observation) |
|---|---|
| `class Model: ObservableObject` | `@Observable class Model` |
| `@Published var items` | `var items` |
| `@StateObject var model = Model()` | `@State var model = Model()` |
| `@ObservedObject var model` | `var model` (or `@Bindable var model` if you need `$`) |
| `@EnvironmentObject var model: Model` | `@Environment(Model.self) var model` |
| `.environmentObject(model)` | `.environment(model)` |

Migrate one model at a time; the two systems work side by side. Your deployment target must be iOS 17 / macOS 14 or later.

## Common mistakes

- **Expecting `@State` to follow a new initial value.** `@State private var name: String` set from `init` takes the first value only; later values from the parent are ignored. If the parent owns it, use `@Binding` or a plain `let`.
- **Creating a model in a view without `@State`.** `let model = Library()` makes a fresh instance whenever the parent re-creates the view, wiping its data.
- **Heavy work in a `@State` initializer.** The expression in `@State private var model = Model()` runs each time the view struct is created, even though SwiftUI keeps only the first instance. Keep `init` cheap and load data in `.task { }`.
- **Tracking things that never change the UI.** Mark caches and loggers with `@ObservationIgnored` so they don't trigger updates.
- **Using a struct with `@Observable`.** The macro only works on classes. For value types, `@State` and `@Binding` are already the right tools.

## FAQ

### What is the difference between @State and @Binding in SwiftUI?
@State creates and owns a value inside a view, while @Binding borrows a value owned by another view so the child can read and write the same storage. The parent passes the binding with a dollar sign, for example $isOn.

### Do I still need @StateObject and @ObservedObject?
Not for new code targeting iOS 17 or later. Mark the class @Observable, keep it in @State where it is created, and pass it to other views as a plain property; use @Bindable when you need bindings into it.

### When should I use @Environment instead of passing a model down?
Use @Environment when many views at different depths need the same model, such as a store, a session or settings. Inject it once with .environment(model) and read it with @Environment(Model.self); pass it directly when only one or two levels need it.

### Why is my @Observable view not updating?
Usually the view never reads the property in body, the object was recreated because it was not held in @State by its owner, or the property is marked @ObservationIgnored. SwiftUI only re-renders views that read a changed property during body.
