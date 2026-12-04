# Shadowdark Phased Combat

A Foundry VTT v14 module that integrates a GM-controlled phased roster into the standard Combat Tracker. It keeps encounter setup controls, replaces the initiative roster and turn-advance controls, and does not automate combat actions. A standalone tracker window is also available.

## Install for local testing

Copy this folder into Foundry's `Data/modules` directory, then enable **Shadowdark Phased Combat** in the world.

## Open the standalone tracker

The phased roster appears automatically in the Combat Tracker. To open a separate window, create a Script macro with:

```js
const api = game.modules.get("shadowdark-phased-combat")?.api;
if (!api) {
    ui.notifications.error("Shadowdark Phased Combat is not active.");
} else {
    await api.open();
}
```

The GM can edit integer initiative values inline in the Combat Tracker. The **Roll PCs & Allies** control rolls initiative for unrolled non-hostile combatants, and **Set Enemy Initiative** assigns one initiative value to all hostile combatants. The Combat Tracker sorts combatants by initiative. During **Declare Actions**, the GM chooses each combatant's action; advancing to the next phase saves those declarations. Other users can view the phase and declarations in the Combat Tracker or standalone window. Completing **Spells** advances the Foundry combat round and clears action choices.
