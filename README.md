# Shadowdark Phased Combat

Shadowdark Phased Combat is a Foundry VTT v14 module for running Shadowdark encounters in six action phases. It replaces the standard combatant roster with a phased roster in Foundry's Combat Tracker while keeping encounter setup and start/end controls. It tracks declarations and initiative order, but does not automate actions, movement, attacks, or spells.

## Requirements and installation

- Foundry VTT v14
- The Shadowdark game system

Place the `shadowdark-phased-combat` folder in Foundry's `Data/modules` directory. In the world, open **Manage Modules** and enable **Shadowdark Phased Combat**.

## Initiative

Use the GM-only initiative icons in the Combat Tracker header; hover over them to see their labels:

- **Roll PCs & Allies** (the former **Roll All** icon) rolls initiative for non-hostile combatants that do not have an initiative yet. Friendly and neutral combatants count as allies. Already-rolled combatants are not rerolled.
- **Set Enemy Initiative** (the former **Roll NPCs** icon) opens a dialog and assigns the entered integer initiative to every combatant with a hostile token disposition.

The tracker follows Foundry's initiative order. When a PC or ally ties an enemy's initiative, allies appear first; the GM can also click an integer initiative value in the roster to edit it directly.

## Action phases

Each round proceeds through:

1. Declare Actions
2. Movement
3. Ranged Attacks
4. Melee Attacks
5. Other
6. Spells

During **Declare Actions**, the GM chooses one action for every combatant: Ranged Attacks, Melee Attacks, Other, or Spells. **Next Phase** remains disabled until all combatants have a choice. Each selection is saved immediately, so players can see declarations as the GM makes them.

All combatants are highlighted during **Declare Actions** and **Movement**. During the remaining phases, the tracker highlights combatants whose declared action matches the current phase. The roster remains in Foundry initiative order.

After **Spells**, **Finish Round** advances the Foundry combat round and clears the declarations for the next round.

## Macros

Create the implementation macros from the source files below using the exact names shown. They can be Script Macros in the world or in Macro compendiums. Copy the launcher scripts into your world as Script Macros. A launcher prefers a matching world macro; if none exists, it searches Macro compendiums and requires a unique exact-name match.

### Death Timer Tracker

Death Timer Tracker is a GM-only countdown tool that works independently of combat. Create a timer with **1d4 + CON**, using the selected character's CON modifier, or **1d3**; either roll has a minimum of 1 round. The table displays each timer's character, Stabil. DC, rounds remaining, and actions. **Tick Timers** reduces active timers by one round, while expired timers remain visible as **DEAD**.

Create a Script Macro named **Death Timer Tracker** from [`macros/death-timer-tracker.js`](./macros/death-timer-tracker.js), either in the world or a Macro compendium. Then create **Death Timer Launcher** in your world from [`macros/death-timer-launcher.js`](./macros/death-timer-launcher.js). Run the launcher as a GM to open the tracker.

No additional configuration is needed. Timers are saved on the current GM user, persist between sessions, and remain private; each GM has a separate set.

### Advance Round

Advance Round opens a window for the GM to choose RollTable events, select a Journal, add round notes, and apply them together while advancing world time.

Create a Script Macro named **Advance Round** from [`macros/advance-round.js`](./macros/advance-round.js), either in the world or a Macro compendium. Then create **Advance Round Launcher** in your world from [`macros/advance-round-launcher.js`](./macros/advance-round-launcher.js). Set the round duration, Journal page and folder names, and RollTable UUIDs in the launcher. An empty UUID list uses all RollTables in the world. Run the launcher as a GM; it passes the configuration to the implementation macro.

If you change an implementation macro, update its world macro or compendium entry. The launcher macros can remain unchanged.

## Player access

Players can view the current phase, visible combatants, and action declarations in the Combat Tracker. Initiative rolls, declarations, enemy initiative, and phase advancement are controlled by the GM.
