---
title: "SwiftData Basics: @Model, @Query and Relationships in a SwiftUI App"
description: "Store data in a SwiftUI app with SwiftData: define @Model classes, fetch with @Query and #Predicate, link models with @Relationship, and preview in memory."
date: 2026-12-13
published: 2026-12-13T20:55
tags: SwiftData, SwiftUI, iOS, Swift, Persistence
tldr: Mark a class with @Model, attach a container with .modelContainer(for:), insert and delete through the modelContext environment value, and read with @Query, which keeps the view updated. Use @Relationship(deleteRule: .cascade, inverse:) for one-to-many links and an in-memory ModelContainer for previews.
---

SwiftData is Apple's persistence framework for Swift: you write ordinary classes, add the **`@Model`** macro, and SwiftData stores them in a database (SQLite under the hood) for you. In a SwiftUI app the whole loop is four pieces: **`@Model`** defines the data, **`.modelContainer(for:)`** creates the store, **`@Environment(\.modelContext)`** inserts and deletes, and **`@Query`** fetches and keeps the view up to date. Relationships between models are plain properties, with **`@Relationship`** for delete rules. This guide builds a small notes app with folders, for **iOS 17 / macOS 14 and later, built with Xcode 26**. `#Unique` and `#Index` need iOS 18 / macOS 15.

![Diagram of SwiftData's pieces: a ModelContainer owns the on-disk store, it hands a ModelContext to the SwiftUI environment, views insert and delete through the context, and @Query views read models from it and refresh when it changes](swiftdata-stack.svg "Figure 1. Container owns the store, context tracks changes, @Query reads and redraws.")

## The short version

| Piece | What it is | Where you use it |
|---|---|---|
| `@Model` | Macro that makes a class persistent and observable | On each data class |
| `ModelContainer` | The database and its schema | Once, at the app's root via `.modelContainer(for:)` |
| `ModelContext` | Tracks inserts, edits and deletes; saves them | `@Environment(\.modelContext)` in views |
| `@Query` | Fetches models, sorted and filtered, and refreshes the view | In views that list data |
| `#Predicate` | Type-checked filter compiled into a database query | Inside `@Query(filter:)` or `FetchDescriptor` |
| `@Relationship` | Delete rule and inverse for a link between models | On the to-many side |
| `@Attribute` | Options for one property (`.unique`, `.externalStorage`) | On individual properties |

You rarely call `save()`. The main context **autosaves** after changes in the UI, and `@Model` classes are observable, so editing a property redraws every view that reads it.

## Step 1: define the models

A model is a `final class` with stored properties and an initializer. Every stored property is persisted unless you mark it `@Transient`. Supported types include the basics (`String`, `Int`, `Double`, `Bool`, `Date`, `UUID`, `URL`, `Data`), optionals, arrays of those, and any `Codable` struct or enum.

```swift Models.swift
import Foundation
import SwiftData

@Model
final class Folder {
    var name: String
    var createdAt: Date

    // One folder has many notes. Deleting the folder deletes its notes.
    @Relationship(deleteRule: .cascade, inverse: \Note.folder)
    var notes: [Note] = []

    init(name: String, createdAt: Date = .now) {
        self.name = name
        self.createdAt = createdAt
    }
}

enum NotePriority: String, Codable, CaseIterable {
    case low, normal, high
}

@Model
final class Note {
    var title: String
    var body: String
    var isPinned: Bool = false
    var priority: NotePriority = NotePriority.normal
    var updatedAt: Date

    // The other end of the relationship. Optional, because a note
    // exists for a moment before it is attached to a folder.
    var folder: Folder?

    init(title: String, body: String = "", updatedAt: Date = .now) {
        self.title = title
        self.body = body
        self.updatedAt = updatedAt
    }
}
```

Two details matter. The relationship is declared on **both** sides, `notes` on `Folder` and `folder` on `Note`, and `inverse: \Note.folder` tells SwiftData they are the same link, so setting `note.folder = folder` also adds the note to `folder.notes`. And the to-many array is **unordered** in the store: the order you append in is not guaranteed after a relaunch, so sort it when you display it.

![Diagram of the Folder and Note models: Folder has name, createdAt and a notes array; Note has title, body, isPinned, priority, updatedAt and an optional folder; a one-to-many arrow links them, labelled with the cascade delete rule and the inverse key path](folder-note-relationship.svg "Figure 2. A one-to-many relationship. Cascade means deleting a Folder deletes its Notes too.")

## Step 2: create the container at the app root

`.modelContainer(for:)` creates the store (in the app's Application Support directory), puts its main context in the environment, and makes every view below it able to query. You only list the root types: `Note` is reachable through the relationship, so SwiftData includes it in the schema automatically. Listing it as well does no harm.

```swift NotesApp.swift
import SwiftUI
import SwiftData

@main
struct NotesApp: App {
    var body: some Scene {
        WindowGroup {
            FolderListView()
        }
        .modelContainer(for: [Folder.self, Note.self])
    }
}
```

If you need options, such as a different file name, a read-only store or no CloudKit sync, build the container yourself with `ModelContainer(for:configurations:)` and a `ModelConfiguration`, then pass it to `.modelContainer(_:)`.

## Step 3: query, insert and delete

`@Query` runs a fetch against the context in the environment and re-runs it whenever matching data changes. Sorting takes a key path or an array of `SortDescriptor`s. Inserting and deleting go through `modelContext`.

```swift FolderListView.swift
import SwiftUI
import SwiftData

struct FolderListView: View {
    @Environment(\.modelContext) private var modelContext
    @Query(sort: \Folder.name) private var folders: [Folder]

    var body: some View {
        NavigationStack {
            List {
                ForEach(folders) { folder in
                    NavigationLink(value: folder) {
                        LabeledContent(folder.name, value: "\(folder.notes.count)")
                    }
                }
                .onDelete(perform: deleteFolders)
            }
            .navigationTitle("Folders")
            .navigationDestination(for: Folder.self) { folder in
                FolderDetailView(folder: folder)
            }
            .toolbar {
                Button("Add Folder", systemImage: "folder.badge.plus", action: addFolder)
            }
            .overlay {
                if folders.isEmpty {
                    ContentUnavailableView("No Folders", systemImage: "folder",
                                           description: Text("Tap + to create one."))
                }
            }
        }
    }

    private func addFolder() {
        modelContext.insert(Folder(name: "Folder \(folders.count + 1)"))
    }

    private func deleteFolders(at offsets: IndexSet) {
        for index in offsets {
            modelContext.delete(folders[index])   // cascade removes its notes
        }
    }
}
```

`@Model` classes are `Hashable` and `Identifiable`, so they work directly with `ForEach`, `NavigationLink(value:)` and `navigationDestination(for:)`. Notice there is no array to update after inserting: the query sees the new folder and the list animates it in.

## Step 4: edit with @Bindable and filter with #Predicate

To edit a model in a form, take it as **`@Bindable`** so you can make bindings like `$note.title`. Changes go straight into the context and are saved by autosave.

For a filter that depends on view input, such as a search field, `@Query` cannot read the view's properties in its declaration. The standard pattern is a small child view that builds its query in `init`, by assigning to the `_notes` storage.

```swift FolderDetailView.swift
import SwiftUI
import SwiftData

struct FolderDetailView: View {
    @Bindable var folder: Folder
    @Environment(\.modelContext) private var modelContext
    @State private var searchText = ""

    var body: some View {
        NoteResults(folderName: folder.name, searchText: searchText)
            .searchable(text: $searchText)
            .navigationTitle($folder.name)          // editable title, saved automatically
            .toolbar {
                Button("New Note", systemImage: "square.and.pencil") {
                    let note = Note(title: "Untitled")
                    modelContext.insert(note)
                    note.folder = folder            // inverse updates folder.notes
                }
            }
    }
}

struct NoteResults: View {
    @Query private var notes: [Note]

    init(folderName: String, searchText: String) {
        let predicate = #Predicate<Note> { note in
            note.folder?.name == folderName &&
            (searchText.isEmpty || note.title.localizedStandardContains(searchText))
        }
        _notes = Query(filter: predicate,
                       sort: \Note.updatedAt, order: .reverse,
                       animation: .default)
    }

    var body: some View {
        List {
            Section("Pinned") { rows(notes.filter(\.isPinned)) }
            Section("Notes") { rows(notes.filter { !$0.isPinned }) }
        }
    }

    private func rows(_ items: [Note]) -> some View {
        ForEach(items) { note in
            NavigationLink {
                NoteEditor(note: note)
            } label: {
                Label(note.title, systemImage: note.isPinned ? "pin.fill" : "note.text")
            }
        }
    }
}

struct NoteEditor: View {
    @Bindable var note: Note

    var body: some View {
        Form {
            TextField("Title", text: $note.title)
            TextField("Body", text: $note.body, axis: .vertical)
            Toggle("Pinned", isOn: $note.isPinned)
            Picker("Priority", selection: $note.priority) {
                ForEach(NotePriority.allCases, id: \.self) { Text($0.rawValue.capitalized) }
            }
        }
        .onChange(of: note.title) { note.updatedAt = .now }
        .onChange(of: note.body) { note.updatedAt = .now }
    }
}
```

`#Predicate` is checked by the compiler and translated into SQL, so only a subset of Swift is allowed: comparisons, `&&`/`||`, optional chaining, `contains`, `localizedStandardContains`, `starts(with:)` and a few more. Calling your own functions or computed properties inside it fails at build time or at runtime. Sort descriptors need a `Comparable` property, and `Bool` is not one, which is why pinned notes are split into a section in memory rather than sorted in the query. This example filters by folder name to keep the predicate simple; in a real app with duplicate names, filter on a stored identifier such as a `UUID` property instead.

![Phone mockup of the finished app: a Work folder with a search field, a pinned note at the top marked with a pin icon, then notes sorted by last edit, and a new-note button in the toolbar](notes-app-mockup.svg "Figure 3. The folder screen: pinned notes first, then newest edits, filtered live by the search field.")

## Step 5: previews with an in-memory store

Previews should never touch the real database. Build an in-memory container, fill it with sample data, and attach it to the preview. On iOS 17 a shared helper works everywhere:

```swift SampleData.swift
import SwiftUI
import SwiftData

@MainActor
enum SampleData {
    static let container: ModelContainer = {
        let config = ModelConfiguration(isStoredInMemoryOnly: true)
        let container = try! ModelContainer(for: Folder.self, Note.self,
                                            configurations: config)
        let work = Folder(name: "Work")
        container.mainContext.insert(work)
        for (title, pinned) in [("Q1 plan", true), ("Standup notes", false), ("Ideas", false)] {
            let note = Note(title: title)
            note.isPinned = pinned
            container.mainContext.insert(note)
            note.folder = work
        }
        return container
    }()
}

#Preview("Folders") {
    FolderListView()
        .modelContainer(SampleData.container)
}

#Preview("Empty") {
    FolderListView()
        .modelContainer(for: Folder.self, inMemory: true)
}
```

The `try!` is acceptable here because it only runs in previews; in app code, handle the error from `ModelContainer(for:configurations:)`.

## Step 6: uniqueness and indexes (iOS 18+)

On iOS 18 and macOS 15, two macros go inside the model body. `#Unique` makes inserts with a matching value **update the existing row** instead of creating a duplicate (an "upsert"), which is ideal when syncing from a server. `#Index` tells SwiftData which properties you sort and filter on so it can build database indexes.

```swift Article.swift
import Foundation
import SwiftData

@available(iOS 18, macOS 15, *)
@Model
final class Article {
    #Unique<Article>([\.remoteID])
    #Index<Article>([\.publishedAt], [\.source, \.publishedAt])

    var remoteID: Int
    var title: String
    var source: String
    var publishedAt: Date

    init(remoteID: Int, title: String, source: String, publishedAt: Date) {
        self.remoteID = remoteID
        self.title = title
        self.source = source
        self.publishedAt = publishedAt
    }
}
```

On iOS 17, the single-property form `@Attribute(.unique) var remoteID: Int` does the same job for one property.

## Common mistakes

- **Expecting relationship arrays to keep their order.** `folder.notes` comes back in no particular order. Sort it, or query the notes with a `SortDescriptor`.
- **Forgetting the inverse, or declaring it on both sides.** Put `@Relationship(inverse:)` on one side only. Without an inverse, cascade deletes and automatic back-links will not behave as you expect.
- **Using `@Query` outside a view.** It only works in SwiftUI views with a container in the environment. In a view model or service, use `modelContext.fetch(FetchDescriptor<Note>(...))`.
- **Putting computed properties or custom functions in `#Predicate`.** Only stored properties and supported operations translate to SQL. Store what you need to filter on.
- **Adding a non-optional property with no default to a shipped model.** Existing rows have no value for it, and a lightweight migration fails. Give new properties a default or make them optional, or write a `SchemaMigrationPlan`.
- **Planning CloudKit sync with `#Unique` or required relationships.** CloudKit-backed stores need optional relationships and default values, and do not support unique constraints. Decide on sync before you design the schema.

## FAQ

### What iOS version does SwiftData require?
SwiftData requires iOS 17, iPadOS 17, macOS 14, watchOS 10, tvOS 17 or visionOS 1 and later. Newer features need newer systems: the #Unique and #Index macros need iOS 18 and macOS 15, and model class inheritance needs iOS 26. If you must support iOS 16 or earlier, use Core Data.

### Do I need to call save() in SwiftData?
Usually not. The main context created by .modelContainer has autosave enabled and saves after UI events and when the app moves to the background. Call try modelContext.save() yourself when you need the data on disk immediately, for example before sharing the file or in a background context you created.

### How do I filter a SwiftData @Query with a value from the view?
Move the list into a child view and build the query in its initializer: create a #Predicate that captures the value, then assign _items = Query(filter: predicate, sort: ...). Each time the parent passes a new value, SwiftUI recreates the child and the query runs with the new filter.

### What is the difference between SwiftData and Core Data?
SwiftData is built on the same storage technology as Core Data but replaces the model editor and NSManagedObject subclasses with Swift macros on plain classes, and replaces NSFetchedResultsController with @Query. Core Data still offers more control, such as fetched properties, custom migrations in more detail and support for older iOS versions.
