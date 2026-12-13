---
title: "SwiftUI Layout Explained: How HStack, VStack, frame and Spacer Actually Size Views"
description: "Why SwiftUI views end up the size they do: the propose-choose-place cycle, how stacks share space, frame vs fixedSize, Spacer, layoutPriority and Layout."
date: 2026-12-13
published: 2026-12-13T12:43
tags: SwiftUI, Layout, iOS, Swift
tldr: In SwiftUI the parent proposes a size, the child chooses its own size, and the parent places it. Stacks offer space to their least flexible children first, Spacer takes what is left, .frame wraps a view in a new frame rather than resizing it, and layoutPriority or fixedSize decide who wins when space runs out.
---

SwiftUI layout feels unpredictable until you know its one rule: **a parent proposes a size, the child decides its own size, and the parent then places the child**. A child is never forced into a size. `Text` can refuse to grow, `Image` ignores the proposal unless it is resizable, and `Color` happily takes everything it is offered. Every surprise you have had with `HStack`, `VStack`, `.frame` and `Spacer` comes from that negotiation. This guide walks through it with a real profile row, for **iOS 17 / macOS 14 and later, built with Xcode 26**. Stacks, `Spacer`, `.frame`, `layoutPriority` and `fixedSize` work back to iOS 13; the `Layout` protocol needs iOS 16 and `containerRelativeFrame` needs iOS 17.

![Diagram of the three-step layout cycle: the parent proposes a size to the child, the child returns the size it chooses, and the parent places the child at a position inside its own bounds](proposal-flow.svg "Figure 1. Every SwiftUI layout pass is the same three steps, repeated down the view tree.")

## The short version

| View or modifier | What it does with the proposed size | Flexibility |
|---|---|---|
| `Text` | Uses as much as it needs, wraps or truncates if offered less | Shrinks, never grows past its text |
| `Image` (not resizable) | Ignores the proposal, uses the image's size | Fixed |
| `Color`, `Rectangle`, shapes | Takes the whole proposal | Fully flexible |
| `Spacer` | Takes all leftover space along the stack's axis | Flexible, with a minimum length |
| `.frame(width:height:)` | Proposes exactly that size to the child, reports that size up | Fixed |
| `.frame(maxWidth: .infinity)` | Grows to the proposal, clamped by min/max | Flexible |
| `.fixedSize()` | Proposes `nil` (ideal size) to the child, ignoring the parent | Fixed at the ideal size |
| `.layoutPriority(1)` | Stack offers this child space before its siblings | Unchanged, but ordered first |

Two consequences follow. First, **modifiers wrap views**, they do not change them: `.frame(width: 200)` puts the view inside a new 200-point-wide frame, and the view inside may still be narrower. Second, **order matters**, because each modifier is a parent of everything written before it.

## Step 1: how an HStack divides its width

A stack does not split space evenly. It works out the space it has (the proposal minus the spacing between children), then visits its children **from least flexible to most flexible**. Each child is offered an equal share of what remains; the child takes what it needs, and the rest goes back into the pool for the next child. Equally flexible children are handled in order. `Spacer`, being the most flexible, comes last and takes whatever is left.

Here is a typical profile row: an avatar, a name and handle, a flexible gap, and a follow button.

```swift ProfileRow.swift
import SwiftUI

struct ProfileRow: View {
    let name: String
    let handle: String

    var body: some View {
        HStack(alignment: .center, spacing: 12) {
            Image(systemName: "person.crop.circle.fill")
                .resizable()
                .frame(width: 44, height: 44)
                .foregroundStyle(.tint)

            VStack(alignment: .leading, spacing: 2) {
                Text(name)
                    .font(.headline)
                    .lineLimit(1)
                Text("@\(handle)")
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
                    .lineLimit(1)
            }
            .layoutPriority(1)

            Spacer(minLength: 8)

            Button("Follow") { }
                .buttonStyle(.borderedProminent)
                .fixedSize()
        }
        .padding(.horizontal, 16)
        .padding(.vertical, 8)
    }
}

#Preview {
    VStack(spacing: 0) {
        ProfileRow(name: "Yifei Zhou", handle: "yifeizhou")
        ProfileRow(name: "A remarkably long display name that will not fit", handle: "long")
    }
}
```

Walk through the second row on a 390-point-wide iPhone. The outer padding removes 32 points, the three gaps of 12 points remove 36, leaving about 322 points. The avatar is fixed at 44. The button has `.fixedSize()`, so it takes its ideal width (about 80 points) whatever it is offered. The text column has `layoutPriority(1)`, so the stack offers it **all the remaining space minus the minimum its lower-priority siblings need** (the Spacer's 8 points). The name truncates with an ellipsis only once it actually runs out of room, and the button never gets squeezed into two lines.

![Bar diagram of a 390-point HStack: 16 points padding on each side, a fixed 44-point avatar, the text column taking the remaining width at layout priority 1, an 8-point minimum spacer, and an 80-point fixed-size Follow button, with 12-point gaps between them](hstack-distribution.svg "Figure 2. How the profile row's 390 points are shared out. The prioritised text column is offered space first.")

Without `layoutPriority(1)`, the text column and the button would compete as equals. On narrow widths the button label can wrap to "Fol-low" or the name truncates far earlier than it needs to. Raising priority is the precise fix: it does not make a view bigger, it changes **who is asked first**.

## Step 2: frame is a new parent, not a resize

`.frame` is the modifier that confuses people most, because it looks like it sets a size. It actually creates a **frame view** that becomes the parent of the view it modifies. A fixed frame proposes its exact size to the child and reports that size upward. A flexible frame (`minWidth`, `maxWidth`, `idealWidth` and their height equivalents) takes the parent's proposal, clamps it between its min and max, and reports that. Inside the frame the child is positioned by `alignment`, which defaults to `.center`.

```swift FrameExamples.swift
import SwiftUI

struct FrameExamples: View {
    var body: some View {
        VStack(spacing: 16) {
            // 1. Fixed frame: Text stays its natural width, centred in 240 points.
            Text("Fixed")
                .frame(width: 240, height: 44)
                .background(.blue.opacity(0.2))

            // 2. Flexible frame: fills the available width, text aligned leading.
            Text("Full width, leading")
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding()
                .background(.green.opacity(0.2))

            // 3. Order matters: padding inside the background...
            Text("Padding then background")
                .padding()
                .background(.orange.opacity(0.3))

            // ...versus padding outside the background.
            Text("Background then padding")
                .background(.orange.opacity(0.3))
                .padding()

            // 4. Clamped: grows with the screen, never wider than 500 points.
            Button("Continue") { }
                .frame(maxWidth: 500)
                .frame(maxWidth: .infinity)
                .buttonStyle(.borderedProminent)
        }
        .padding()
    }
}

#Preview { FrameExamples() }
```

Example 4 is a common pattern for iPad: the inner frame caps the width at 500 points, the outer frame takes the full row and centres the capped frame inside it. Note that the button's own background is drawn by the button style, which sees only the button's natural size; to get a full-width bordered button, put `.frame(maxWidth: .infinity)` **inside** the label, as in `Button { } label: { Text("Continue").frame(maxWidth: .infinity) }`.

## Step 3: fixedSize and equal-height cards

`fixedSize()` proposes `nil` to its child, which means "use your ideal size", and then ignores what its parent offered. On text this stops truncation (the text may overflow its parent instead). The more useful variant is `fixedSize(horizontal: false, vertical: true)`: keep the width flexible, but let the height be whatever the content needs. Combined with a flexible frame, it gives you a row of cards that all match the tallest one.

```swift EqualHeightCards.swift
import SwiftUI

struct Card: View {
    let title: String
    let detail: String

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            Text(title).font(.headline)
            Text(detail).font(.subheadline).foregroundStyle(.secondary)
        }
        .padding(12)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .background(.fill.tertiary, in: .rect(cornerRadius: 12))
    }
}

struct EqualHeightCards: View {
    var body: some View {
        HStack(alignment: .top, spacing: 12) {
            Card(title: "Plan", detail: "Two lines of detail text here.")
            Card(title: "Build", detail: "A longer description that wraps onto three or four lines on an iPhone.")
            Card(title: "Ship", detail: "Short.")
        }
        .fixedSize(horizontal: false, vertical: true)
        .padding()
    }
}

#Preview { EqualHeightCards() }
```

The `HStack` asks each card for its ideal height, takes the largest, and because every card has `maxHeight: .infinity`, each card stretches to that height. Without the `fixedSize` modifier, the `maxHeight: .infinity` frames would make the stack as tall as the whole screen.

## Step 4: sizing relative to the container

When you need "two thirds of the screen width" the old answer was `GeometryReader`, which takes all offered space and changes the layout of everything around it. On iOS 17 and later, `containerRelativeFrame` is the better tool. It sizes a view relative to the nearest **container**: the window or screen, a `NavigationStack`, a `NavigationSplitView` column, a `TabView` tab, or a scroll view such as `ScrollView` or `List`, excluding safe-area insets.

```swift CardCarousel.swift
import SwiftUI

struct CardCarousel: View {
    let colors: [Color] = [.blue, .purple, .pink, .orange, .teal, .indigo]

    var body: some View {
        ScrollView(.horizontal) {
            LazyHStack(spacing: 12) {
                ForEach(colors.indices, id: \.self) { index in
                    RoundedRectangle(cornerRadius: 16)
                        .fill(colors[index].gradient)
                        // Each card spans 2 of 3 columns of the scroll view's width.
                        .containerRelativeFrame(.horizontal, count: 3, span: 2, spacing: 12)
                        .frame(height: 160)
                        .overlay(Text("Card \(index + 1)").font(.title2.bold()).foregroundStyle(.white))
                }
            }
            .scrollTargetLayout()
        }
        .contentMargins(.horizontal, 16, for: .scrollContent)
        .scrollTargetBehavior(.viewAligned)
        .scrollIndicators(.hidden)
    }
}

#Preview { CardCarousel() }
```

`count: 3, span: 2, spacing: 12` divides the scroll view's visible width into three columns with 12-point gaps and makes each card two columns wide, so the next card peeks in from the edge. It adapts to rotation and iPad split view with no geometry code.

## Step 5: when stacks are not enough, write a Layout

If no combination of stacks and frames gives you the arrangement you want, the `Layout` protocol (iOS 16+) lets you write the negotiation yourself. You implement two methods: `sizeThatFits(proposal:subviews:cache:)` reports your size, and `placeSubviews(in:proposal:subviews:cache:)` positions each child. This one makes all buttons as wide as the widest, something a plain `HStack` cannot do.

```swift EqualWidthHStack.swift
import SwiftUI

struct EqualWidthHStack: Layout {
    var spacing: CGFloat = 8

    func sizeThatFits(proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) -> CGSize {
        guard !subviews.isEmpty else { return .zero }
        let cell = largestIdealSize(of: subviews)
        let gaps = spacing * CGFloat(subviews.count - 1)
        return CGSize(width: cell.width * CGFloat(subviews.count) + gaps, height: cell.height)
    }

    func placeSubviews(in bounds: CGRect, proposal: ProposedViewSize, subviews: Subviews, cache: inout ()) {
        guard !subviews.isEmpty else { return }
        let cell = largestIdealSize(of: subviews)
        let cellProposal = ProposedViewSize(width: cell.width, height: cell.height)
        var x = bounds.minX + cell.width / 2
        for subview in subviews {
            subview.place(at: CGPoint(x: x, y: bounds.midY), anchor: .center, proposal: cellProposal)
            x += cell.width + spacing
        }
    }

    private func largestIdealSize(of subviews: Subviews) -> CGSize {
        subviews
            .map { $0.sizeThatFits(.unspecified) }
            .reduce(.zero) { CGSize(width: max($0.width, $1.width), height: max($0.height, $1.height)) }
    }
}

#Preview {
    EqualWidthHStack(spacing: 12) {
        Button("No") { }.frame(maxWidth: .infinity)
        Button("Maybe later") { }.frame(maxWidth: .infinity)
        Button("Yes") { }.frame(maxWidth: .infinity)
    }
    .buttonStyle(.bordered)
    .padding()
}
```

`sizeThatFits(.unspecified)` asks each child for its ideal size, the same question `fixedSize()` asks. Each button gets `.frame(maxWidth: .infinity)` so it actually expands to the cell width it is offered instead of staying at its natural size.

![Phone mockup comparing two profile rows: without layout priority the long name truncates early and the Follow button wraps onto two lines; with layout priority and fixedSize the name uses all the free space and the button stays on one line](row-mockup.svg "Figure 3. The same row before and after layoutPriority(1) on the text and fixedSize() on the button.")

## Which tool for which problem?

| You want… | Use |
|---|---|
| Push two views to opposite edges | `Spacer()` between them in an `HStack` |
| A view to fill the width, content aligned left | `.frame(maxWidth: .infinity, alignment: .leading)` |
| One label to win when space is tight | `.layoutPriority(1)` on that label |
| A button or tag that must never wrap | `.fixedSize()` |
| Equal-height cards in a row | `maxHeight: .infinity` frames plus `.fixedSize(horizontal: false, vertical: true)` on the stack |
| A fraction of the screen or scroll view | `.containerRelativeFrame` (iOS 17+) |
| A different layout when content does not fit | `ViewThatFits` (iOS 16+) |
| Equal-width children or a custom flow | A type conforming to `Layout` (iOS 16+) |

## Common mistakes

- **Using `.frame(width:)` to make text "fill" a row.** A fixed frame centres the text in a box; it does not stretch it. Use `.frame(maxWidth: .infinity, alignment: .leading)`.
- **Putting `.background` before `.padding` and wondering why the colour is tight.** Modifiers apply outward. Pad first, then add the background, if the background should include the padding.
- **Reaching for `GeometryReader` for simple proportions.** It accepts all proposed space, which breaks the layout around it. `containerRelativeFrame`, flexible frames or a custom `Layout` are almost always cleaner.
- **Fighting truncation with `fixedSize()` everywhere.** A fixed-size text can overflow the screen. Raise `layoutPriority` on the important label and let the less important one truncate.
- **Expecting `Spacer` to work outside a stack the same way.** Outside a stack it expands on both axes; inside a `VStack` it only expands vertically. A `Spacer(minLength: 0)` also removes the default minimum gap, which is a common reason two views touch.
- **Forgetting stack spacing.** `HStack` and `VStack` add a platform default gap between children when `spacing` is `nil`. Pass `spacing: 0` when you need views flush together.

## FAQ

### Why does my SwiftUI Text truncate when there is space on screen?
The stack offered the text an equal share of the remaining width, and a sibling (often a button or another label) took the rest. Add .layoutPriority(1) to the text that matters so the stack offers it space first, and use .fixedSize() on small controls that must keep their natural width.

### What is the difference between .frame(width:) and .frame(maxWidth:) in SwiftUI?
.frame(width:) creates a fixed frame that proposes exactly that width to its child and always reports that width to its parent. .frame(maxWidth:) creates a flexible frame that takes the width its parent offers, up to the maximum. Use maxWidth: .infinity to fill available space and the alignment parameter to position the content inside it.

### How does Spacer work in an HStack or VStack?
Spacer is the most flexible child of a stack, so the stack sizes it last and it takes all the space the other children did not use along the stack's axis. Its minLength sets how small it may shrink; with the default nil it keeps the system's standard spacing, and Spacer(minLength: 0) lets it collapse to nothing.

### Should I use GeometryReader or containerRelativeFrame?
On iOS 17 and later, use containerRelativeFrame whenever you need a size relative to the screen, a navigation container or a scroll view, because it does not disturb the layout of surrounding views. Keep GeometryReader for cases where you need to read a view's actual frame or coordinates, for example to drive a visual effect.
