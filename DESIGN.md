---
name: Verifik MCP
description: Obsidian console for Verifik's hosted MCP server.
colors:
  obsidian: "#050505"
  drawer: "#0b0b0d"
  frost: "rgba(5, 5, 5, 0.6)"
  ink: "#f4f5f7"
  white: "#ffffff"
  mist: "#f4f5ff"
  muted: "#c8c8d2"
  faint: "#a3a3b0"
  nav-ink: "#d5d5de"
  display-fade: "#71717a"
  on-pill: "#000000"
  glass: "rgba(255, 255, 255, 0.03)"
  line: "rgba(255, 255, 255, 0.1)"
  line-soft: "rgba(255, 255, 255, 0.08)"
  line-hair: "rgba(255, 255, 255, 0.06)"
  cobalt: "#2642FF"
  cobalt-hover: "#3a54ff"
  cyan: "#00FFE0"
  status: "#4ade80"
  status-wash: "rgba(74, 222, 128, 0.1)"
  copied: "rgba(74, 222, 128, 0.16)"
  fail: "#fecaca"
typography:
  display:
    fontFamily: "Outfit, \"Segoe UI\", sans-serif"
    fontSize: "clamp(2rem, 4.6vw, 4.35rem)"
    fontWeight: 700
    lineHeight: 0.98
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "Outfit, \"Segoe UI\", sans-serif"
    fontSize: "clamp(1.7rem, 2.5vw, 2.2rem)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  title:
    fontFamily: "Outfit, \"Segoe UI\", sans-serif"
    fontSize: "1.05rem"
    fontWeight: 600
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Outfit, \"Segoe UI\", sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.5
    letterSpacing: "normal"
  label:
    fontFamily: "\"JetBrains Mono\", ui-monospace, \"SFMono-Regular\", Menlo, Consolas, monospace"
    fontSize: "13px"
    fontWeight: 400
    letterSpacing: "normal"
rounded:
  pill: "99px"
  surface: "16px"
  inset: "12px"
  control: "10px"
  tight: "8px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "28px"
  section: "72px"
components:
  button-primary:
    backgroundColor: "{colors.white}"
    textColor: "{colors.on-pill}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  button-primary-hover:
    backgroundColor: "{colors.mist}"
    textColor: "{colors.on-pill}"
  button-cobalt:
    backgroundColor: "{colors.cobalt}"
    textColor: "{colors.white}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  button-cobalt-hover:
    backgroundColor: "{colors.cobalt-hover}"
    textColor: "{colors.white}"
  button-secondary:
    backgroundColor: "transparent"
    textColor: "{colors.white}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  button-secondary-hover:
    backgroundColor: "rgba(255, 255, 255, 0.04)"
    textColor: "{colors.white}"
  button-copied:
    backgroundColor: "{colors.copied}"
    textColor: "{colors.status}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  button-failed:
    backgroundColor: "transparent"
    textColor: "{colors.fail}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "36px"
  status-pill:
    backgroundColor: "{colors.status-wash}"
    textColor: "{colors.status}"
    rounded: "{rounded.pill}"
    padding: "0 12px 0 10px"
    height: "28px"
  status-pill-hero:
    backgroundColor: "{colors.status-wash}"
    textColor: "{colors.status}"
    rounded: "{rounded.pill}"
    padding: "0 12px 0 10px"
    height: "32px"
  badge:
    backgroundColor: "rgba(255, 255, 255, 0.06)"
    textColor: "{colors.white}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "22px"
  tag:
    backgroundColor: "transparent"
    textColor: "#e7e7ef"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "20px"
  tag-confirm:
    backgroundColor: "transparent"
    textColor: "{colors.cyan}"
    rounded: "{rounded.pill}"
    padding: "0 8px"
    height: "20px"
  card:
    backgroundColor: "{colors.glass}"
    textColor: "{colors.ink}"
    rounded: "{rounded.surface}"
    padding: "16px"
  input-search:
    backgroundColor: "rgba(5, 5, 5, 0.82)"
    textColor: "{colors.white}"
    rounded: "{rounded.inset}"
    padding: "0 14px"
    height: "46px"
  nav:
    backgroundColor: "{colors.frost}"
    textColor: "{colors.nav-ink}"
    height: "64px"
---

# Design System: Verifik MCP

## Overview

**Creative North Star: "The Obsidian Connection Plate"**

The page is a dark instrument whose first object is the hosted server URL. Obsidian is the ground. Grouped content sits on glass. The URL plate is the one lifted object: a cobalt-to-cyan rim, a near-black well, and a single deep shadow. Cobalt and cyan otherwise read as light, pooled in the top corners and reused for text selection, the focus ring, and the confirm tag.

The voice is a console. Outfit carries the interface at a 16px body. JetBrains Mono carries every string a developer copies or a machine identifies: the URL, tool names, commands, headers, the MCP badge, and both version pills. The measure is one column inside 1120px, with repeating panels opening to two columns from 900px. Motion is a status-dot pulse and smooth scrolling, and both yield when the user prefers reduced motion.

The hero status pill is a brief-pinned status control. It sits above the headline and reads `MCP Server v<version> · Streamable HTTP`, with the same green dot as the nav pill that reads `v<version>`. The wordmark and the favicon are the supplied SVGs.

**Key Characteristics:**

- Obsidian ground, glass panels, and a single lifted URL plate
- Cobalt and cyan used as light, with one solid cobalt pill
- White, cobalt, and transparent pills at a 99px radius
- Outfit for the interface, JetBrains Mono for machine strings
- A nav version pill and a brief-pinned hero status pill
- The supplied SVG wordmark and favicon, with no rasters

## Colors

A near-black field, cool gray text, two signal hues, and a live green. The color scheme is dark.

### Primary

- **Signal Cobalt** (`#2642FF`): The solid accent and the leading light. It fills the cobalt pill, leads the URL rim at 95% opacity, tints text selection at 55% opacity on white, and forms the left glow at 34% opacity. Hover on the cobalt pill moves to Cobalt Hover (`#3a54ff`).

### Secondary

- **Signal Cyan** (`#00FFE0`): The second light. It ends the URL rim at 70% opacity, draws the 2px focus ring, colors the confirm tag, and forms the right glow at 12% opacity.

### Tertiary

- **Live Green** (`#4ade80`): The status dot, status-pill text, and copied-button text.
- **Status Wash** (`rgba(74, 222, 128, 0.1)`): The fill behind both status pills.
- **Copied Wash** (`rgba(74, 222, 128, 0.16)`): The fill of a button that has just copied.
- **Copy Rose** (`#fecaca`): The text of a failed copy, with the button border at half that strength. It appears on that state only.

### Neutral

- **Obsidian** (`#050505`): The page ground, the theme color, and the favicon plate. The scrollbar thumb is white at 22% opacity on this ground.
- **Drawer Black** (`#0b0b0d`): The mobile navigation sheet.
- **Frost** (`rgba(5, 5, 5, 0.6)`): The fixed nav, blurred 16px.
- **Instrument Ink** (`#f4f5f7`): Default body text.
- **White** (`#ffffff`): Primary pills, machine strings that should read at full strength, and the top of the display gradient.
- **Mist** (`#f4f5ff`): Primary-pill hover and the wordmark and favicon mark.
- **Muted** (`#c8c8d2`): Ledes, notes, tool descriptions, and section leads.
- **Faint** (`#a3a3b0`): Mono labels, group counts, tool meta, and footer meta.
- **Nav Ink** (`#d5d5de`): Navigation and footer links. Hover turns them white.
- **Display Fade** (`#71717a`): The bottom stop of the headline gradient.
- **On Pill** (`#000000`): Text on white pills, including the skip link.
- **Glass** (`rgba(255, 255, 255, 0.03)`): Panels, registry groups, auth cards, and the stats strip.
- **Line** (`rgba(255, 255, 255, 0.1)`): The border on glass surfaces and the mobile sheet.
- **Line Soft** (`rgba(255, 255, 255, 0.08)`): Dividers in the stats strip, registry headers, definition lists, and the footer.
- **Line Hair** (`rgba(255, 255, 255, 0.06)`): The nav's bottom edge, tool rows, and the inset wells.

Badge and tag strokes are white at 16% opacity. The secondary pill stroke is white at 20% opacity, rising to 45% on hover. The tool search and the menu button use a 14% white stroke.

### Named Rules

**The Light, Not Fill Rule.** Cobalt and cyan act as light: the corner glows, the URL rim, text selection, and the cyan focus ring. The cobalt pill is the only solid cobalt fill. Cyan does not fill a button or a panel.

**The Live Green Rule.** Green is the live dot, the status-pill text, and the copied-button wash. A failed copy uses Copy Rose. Green does not decorate headings or panels.

## Typography

**Display Font:** Outfit (with Segoe UI, sans-serif)

**Body Font:** Outfit (with Segoe UI, sans-serif)

**Label/Mono Font:** JetBrains Mono (with ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)

**Character:** Both faces load from Google Fonts. Outfit is a geometric sans with tight display tracking and a plain 16px body. JetBrains Mono is the machine voice. Weights in use are Outfit 400, 500, 600, and 700, and JetBrains Mono 400 and 500.

### Hierarchy

- **Display** (700, `clamp(2rem, 4.6vw, 4.35rem)`, line-height 0.98, tracking -0.03em): The hero headline. Line breaks balance, and the measure caps at 11.2em. The color is white. Where background clipping is supported, it fades downward from white to Display Fade. Without that clipping, it stays solid white.
- **Headline** (600, `clamp(1.7rem, 2.5vw, 2.2rem)`, line-height 1.1, tracking -0.03em): Section headings, with balanced line breaks.
- **Title** (600, 1.05rem, tracking -0.02em): Panel and auth-card titles. Registry group titles are 1rem at the same weight and tracking. Stat figures are 1.35rem, weight 600, tracking -0.03em, with tabular numbers. The protocol cell is 1.12rem at line-height 1.15.
- **Body** (400, 16px, line-height 1.5): Default reading text. The hero lede is 1.0625rem, line-height 1.55, Muted, on a 66ch measure. Section leads are 1.02rem, line-height 1.55, Muted, on a 68ch measure. Notes are 0.92rem. Prose links inherit the surrounding color and keep the default underline.
- **Label** (JetBrains Mono, 400, 13px): Tool names and endpoint lines. The URL value is 14px. Code blocks and spec rows are 12.5px at line-height 1.55. Badges are 11px, weight 500, tracking 0.14em. The URL's field label is 11px, uppercase, tracking 0.14em, in Faint. Status pills are 12px, weight 500, tracking 0. Tags are 10px, uppercase, tracking 0.08em. Inline code inside prose is 0.86em and white.

### Named Rules

**The Two Faces Rule.** Outfit sets interface prose, titles, and buttons. JetBrains Mono sets every machine string: URLs, tool names, commands, headers, badges, tags, and versions.

**The Tight Display Rule.** Display, headlines, and stat figures use -0.03em tracking. Body copy and the status pill use normal tracking.

## Layout

The page is one centered column. The container is `min(1120px, calc(100% - 48px))`. At 720px and below, the inset tightens to `calc(100% - 32px)`.

The nav is fixed at 64px. The hero clears it with 104px of top padding and 8px below, reduced to 92px of top padding at 720px and below. Sections open with 72px of top padding, or 56px at 720px and below. The footer begins 80px after the last section, with 28px above its content and 40px below.

Client panels stack in one column with a 14px gap and a 22px lead-in, then split into two equal columns from 900px. The auth block splits at the same breakpoint into a 0.92 / 1.08 pair. The stats strip is four columns and folds to two by two at 720px, gaining a Line Soft rule under the first row. The tool filter sticks 12px below the nav.

Inner spacing repeats at 4, 8, 12, and 16px. The URL plate starts 28px under the lede. The hero pill leaves 18px between itself and the headline.

### Named Rules

**The One Column Rule.** Prose stays in the 1120px column. Repeating panels become two columns from 900px. The stats strip is four cells inside the hero, folding to two by two at 720px.

## Elevation & Depth

Depth is tonal. Glass sits on Obsidian. Inset wells sit darker inside the glass. The nav is a frosted sheet of the same Obsidian at 60% opacity with a 16px blur and a Line Hair bottom edge. Corner light is two blurred ellipses in a 760px band: a cobalt ellipse 640 by 420px, placed 80px off the left and 40px above the top, at 34% opacity and an 8px blur; a cyan ellipse 480 by 320px, placed 60px off the right and 80px down, at 12% opacity and the same blur. Code wells use black at 45% opacity. Spec rows use black at 35% opacity. Both are flat fills with a Line Hair border. The tool search uses Obsidian at 82% opacity, a 16px blur, and a 14% white stroke.

The URL plate is the exception that lifts. Its frame is 16px with 1px of padding. That padding is a 100-degree gradient from cobalt at 95% opacity to cyan at 70% opacity. The inner well is `rgba(8, 8, 10, 0.94)` with a 15px radius so it sits inside the rim.

### Shadow Vocabulary

- **Plate** (`box-shadow: 0 22px 50px rgba(0, 0, 0, 0.45)`): The URL frame only.

### Named Rules

**The Flat Glass Rule.** Panels, the stats strip, and the nav stay flat. Depth is the glass fill, the 1px border, and the 16px blur. The only drop shadow is the URL plate.

## Shapes

Pills are the action silhouette. Buttons, the skip link, badges, tags, and both status pills use a 99px radius. Panels, registry groups, the stats strip, and the URL frame use 16px. Code blocks, spec rows, and the tool search use 12px. The menu button uses 10px. Links in the mobile sheet use 8px. The status dot is a 7px circle.

The favicon is a separate asset: a 64px Obsidian tile with a 14px corner drawn inside the SVG, and the mark in Mist. That corner belongs to the file, not to the page radius scale.

### Named Rules

**The Pill and Panel Rule.** Buttons, badges, tags, and status controls are 99px pills. Groups of content are 16px panels. The tool search and inset machine text sit in a 12px well.

## Components

### Buttons

White, cobalt, and transparent pills share one chrome: 36px tall, padding 0 16px, 99px radius, Outfit at 0.92rem and weight 500, a 1px border, and an 8px gap when a control holds more than the label. Hover swaps the fill immediately. Pressing a button moves it down 1px. Keyboard focus is a 2px Signal Cyan outline, 3px outside the control. The skip link is the same white pill, with padding 8px 14px, parked off-screen until focused.

- **Primary:** White fill, On Pill text. Hover fills with Mist. This is the copy control on the URL plate, the install links, and Verifik Docs.
- **Cobalt:** Signal Cobalt fill, white text. Hover uses Cobalt Hover. This is the API tokens link.
- **Secondary:** Transparent fill, white text, border white at 20% opacity. Hover raises the border to 45% and adds a 4% white wash. This is the default copy control, the disclosure summary, and the Dashboard link.
- **Copied:** Copied Wash fill, Live Green text, transparent border. The label reads Copied!
- **Failed:** Transparent fill, Copy Rose text, border at half-strength Copy Rose. The label reads Copy failed.

### Chips

- **MCP badge:** 22px tall, padding 0 8px, JetBrains Mono 11px at weight 500, tracking 0.14em, white text, 6% white fill, 16% white border. It sits in the lockup, after the wordmark.
- **Tag:** 20px tall, padding 0 8px, mono 10px, uppercase, tracking 0.08em, text `#e7e7ef`, 16% white border, no fill. The confirm tag turns the border to cyan at 45% opacity and the text to Signal Cyan.
- **Status pill:** A brief-pinned status control, not a decorative label. Live Green text on Status Wash, a 7px Live Green dot, JetBrains Mono 12px at weight 500, tracking 0, padding 0 12px 0 10px. The nav instance is 28px tall and reads `v<version>`. The hero instance is 32px tall, sits 18px above the headline, and reads `MCP Server v<version> · Streamable HTTP`. The dot pulses for 2.2s, easing out, fading to 0.45 opacity and scaling to 0.82, and only when reduced motion is not requested. Both instances ship together.

### Cards / Containers

- **Corner style:** 16px on panels, auth cards, registry groups, and the stats strip.
- **Background:** Glass.
- **Shadow strategy:** None. See the Flat Glass Rule.
- **Border:** 1px Line. Internal splits use Line Soft or Line Hair.
- **Internal padding:** 16px on panels and auth cards. Group headers use 14px 16px. Tool rows use 12px 16px 13px. Stat cells use 16px 18px 15px.
- **Hover:** A stat cell and a secondary pill both wash with white at 4% opacity. A mobile-sheet link washes at 5%.

### Inputs / Fields

- **Style:** The tool filter is the only field. It is 46px tall, 12px radius, padding 0 14px, JetBrains Mono 13px, white text, a 14% white border, and Obsidian at 82% opacity with a 16px blur. The placeholder is `#b7b7c4`. It sticks 12px below the nav.
- **Focus:** The same 2px Signal Cyan outline, 3px outside the field.
- **Error / Disabled:** Copy failure is a button state. Fields have no error or disabled styling.

### Navigation

The bar is fixed, 64px tall, Frost fill, 16px blur, Line Hair along the bottom. The lockup is the wordmark at 26px tall (22px at 720px and below) plus the MCP badge, with 10px between them. Links are Nav Ink at 0.95rem and weight 400, with no underline, a 20px gap, and a white hover. The version pill closes the bar.

At 720px and below the horizontal links hide. A 40px menu button, 10px radius, 14% white border, opens a full-width Drawer Black sheet pinned under the bar. Sheet links keep the Nav Ink color, gain 10px 12px of padding and an 8px radius, and wash with 5% white on hover. Footer links match the bar links. Footer meta is Faint at 0.85rem.

### URL plate

The signature object, and the primary action. A 16px frame with 1px of gradient padding, the Plate shadow, and a 15px inner well at `rgba(8, 8, 10, 0.94)`. Inside, an uppercase mono label (11px, tracking 0.14em, Faint) reads Server, the URL is mono 14px in white on one line, and the primary copy pill sits at the end. The label hides at 720px and below. The URL ellipsizes rather than wrapping.

### Code wells

12px radius, padding 12px 14px, black at 45% opacity, Line Hair border, JetBrains Mono 12.5px, line-height 1.55, text `#ececf4`. Spec rows share the radius and the hairline, use black at 35% opacity, and place the copy pill on the same row as the header.

### Brand mark

The wordmark is the supplied SVG, shown at 26px tall in the nav and the footer, and at 22px tall at 720px and below. The favicon is the supplied SVG, served for `/favicon.svg`: Obsidian tile, 14px corner inside the file, mark in Mist. No raster stands in for either file.

### Named Rules

**The Copy Return Rule.** A copy control shows Copied! or Copy failed, then restores its label after 1600ms.

## Do's and Don'ts

### Do:

- **Do** keep the ground on Obsidian and put grouped content on Glass with a 1px Line border and a 16px blur.
- **Do** use the white pill for the primary copy and install actions, and the cobalt pill for the token destination.
- **Do** mark keyboard focus with a 2px Signal Cyan outline, 3px outside the control, and keep the skip link a white pill.
- **Do** keep both status pills: the nav version, and the hero line `MCP Server v<version> · Streamable HTTP` with its live dot.
- **Do** use the supplied wordmark SVG and favicon SVG.
- **Do** stop the status-dot pulse and smooth scrolling when the user prefers reduced motion.
- **Do** leave navigation and footer links ununderlined, in Nav Ink, turning white on hover.

### Don't:

- **Don't** fill panels or body text with cobalt or cyan. Cyan stays on the focus ring, the confirm tag, the glow, and the URL rim.
- **Don't** add a drop shadow to glass panels, the nav, or the stats strip. The plate shadow belongs to the URL frame only.
- **Don't** use a hard offset shadow.
- **Don't** set machine strings in Outfit, or interface prose in JetBrains Mono.
- **Don't** place a decorative label above a headline. The line above the hero headline is the status pill, including its live dot.
- **Don't** recolor prose links to cobalt. They inherit the surrounding text and keep the underline.
- **Don't** introduce a raster, a third typeface, or a display face other than Outfit.
