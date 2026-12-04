# Shadowdark Phased Combat

A Foundry VTT v14 module prototype that opens a separate, GM-controlled phased combat window. It does not replace the Combat Tracker or automate combat actions.

## Install for local testing

Copy this folder into Foundry's `Data/modules` directory, then enable **Shadowdark Phased Combat** in the world.

## Open the tracker

Create a Script macro with:

```js
const api = game.modules.get("shadowdark-phased-combat")?.api;
if (!api) {
    ui.notifications.error("Shadowdark Phased Combat is not active.");
} else {
    await api.open();
}
```

The GM can choose each combatant's action during **Declare Actions**, save declarations, and advance phases. Other users can open the same window to view the phase and declarations. Completing **Spells** advances the Foundry combat round and clears action choices.
