# Shadowdark Phased Combat

Shadowdark Phased Combat is a Foundry VTT v14 module for running Shadowdark
encounters in six action phases. It replaces the standard combatant roster with
a phased roster in Foundry's Combat Tracker while keeping encounter setup and
start/end controls. It tracks declarations and initiative order, but does not
automate actions, movement, attacks, or spells.

## Requirements and installation

- Foundry VTT v14
- The Shadowdark game system

Place the `shadowdark-phased-combat` folder in Foundry's `Data/modules`
directory. In the world, open **Manage Modules** and enable **Shadowdark Phased
Combat**.

## Initiative

Use the GM-only initiative icons in the Combat Tracker header; hover over them
to see their labels:

- **Roll PCs & Allies** (the former **Roll All** icon) rolls initiative for
  non-hostile combatants that do not have an initiative yet. Friendly and
  neutral combatants count as allies. Already-rolled combatants are not rerolled.
- **Set Enemy Initiative** (the former **Roll NPCs** icon) opens a dialog and
  assigns the entered integer initiative to every combatant with a hostile
  token disposition.

The tracker follows Foundry's initiative order. When a PC or ally ties an
enemy's initiative, allies appear first; the GM can also click an integer
initiative value in the roster to edit it directly.

## Action phases

Each round proceeds through:

1. Declare Actions
2. Movement
3. Ranged Attacks
4. Melee Attacks
5. Other
6. Spells

During **Declare Actions**, the GM chooses one action for every combatant:
Ranged Attacks, Melee Attacks, Other, or Spells. **Next Phase** remains
disabled until all combatants have a choice. Each selection is saved
immediately, so players can see declarations as the GM makes them.

All combatants are highlighted during **Declare Actions** and **Movement**.
During the remaining phases, the tracker highlights combatants whose declared
action matches the current phase. The roster remains in Foundry initiative
order.

After **Spells**, **Finish Round** advances the Foundry combat round and clears
the declarations for the next round.

## Death Timer Tracker POC

A standalone Script Macro is available at
[`macros/death-timer-tracker.js`](./macros/death-timer-tracker.js). Create a
Script Macro in Foundry, paste in that file's contents, and run it as a GM.
It opens a tracker window with a character selector, a **Stabil. DC** field,
and buttons to create a timer by rolling **1d4 + CON** or **1d3**. The first
roll uses the selected character's CON modifier; either result has a minimum
of 1 round. The table shows each timer's character, DC, remaining **Rounds**
(hover for “combat rounds remaining”), and **Actions** as the last column.
Each timer has a **Remove** button. A **Tick Timers** button is at the bottom.
Run the macro again to reopen the tracker if you close its window. Timers at
zero remain visible as **EXPIRED**.

The macro works independently of combat. It saves entries on the current GM
user, so they persist between sessions and remain private, but each GM has a
separate set of timers.

## Player access

Players can view the current phase, visible combatants, and action declarations
in the Combat Tracker. Initiative rolls, declarations, enemy initiative, and
phase advancement are controlled by the GM.
