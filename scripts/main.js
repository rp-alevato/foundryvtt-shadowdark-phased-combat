const MODULE_ID = "shadowdark-phased-combat";
const PHASE_FLAG = "phaseState";
const ACTION_FLAG = "declaredAction";

// Keep the phase names and action values in one place for the UI and phase checks.
const PHASES = [
    "Declare Actions",
    "Movement",
    "Ranged Attacks",
    "Melee Attacks",
    "Other",
    "Spells",
];

// These are the action choices the GM can assign during Declare Actions.
const ACTIONS = [
    { value: "ranged", label: "Ranged Attacks", phase: 2 },
    { value: "melee", label: "Melee Attacks", phase: 3 },
    { value: "other", label: "Other", phase: 4 },
    { value: "spells", label: "Spells", phase: 5 },
];

let tracker;
const updatingCombats = new Set();
const pendingActionSaves = new Map();

// Prefer Foundry's sorted turn list; fall back to the combatants if it's unavailable.
function getCombatants(combat) {
    if (Array.isArray(combat.turns)) return combat.turns;
    return Array.from(combat.combatants ?? []);
}

// Foundry supplies the normal initiative order. This copy only changes tied
// numeric scores for display, putting allies before enemies without changing combat.
function getCombatantsForDisplay(combat) {
    const combatants = [...getCombatants(combat)];
    for (let start = 0; start < combatants.length;) {
        const initiative = combatants[start].initiative;
        if (!Number.isFinite(initiative)) {
            // An unrolled combatant has no initiative tie to resolve.
            start++;
            continue;
        }

        let end = start + 1;
        while (end < combatants.length && combatants[end].initiative === initiative) end++;

        const tiedCombatants = combatants.slice(start, end);
        if (tiedCombatants.some(isEnemy) && tiedCombatants.some(combatant => !isEnemy(combatant))) {
            combatants.splice(
                start,
                tiedCombatants.length,
                ...tiedCombatants.filter(combatant => !isEnemy(combatant)),
                ...tiedCombatants.filter(isEnemy)
            );
        }
        start = end;
    }
    return combatants;
}

// Read the saved phase for this round; use Declare Actions if no valid phase is saved.
function getPhaseIndex(combat) {
    const state = combat.getFlag(MODULE_ID, PHASE_FLAG);
    if (!state || state.round !== combat.round || !Number.isInteger(state.phase)) return 0;
    return Math.min(Math.max(state.phase, 0), PHASES.length - 1);
}

// Get this combatant's declared action, but only if it was saved for this round.
function getAction(combatant, round) {
    const state = combatant.getFlag(MODULE_ID, ACTION_FLAG);
    return state?.round === round ? state.action : "";
}

// Treat hostile tokens as enemies; friendly and neutral tokens are allies.
function isEnemy(combatant) {
    return combatant.token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE;
}

// Create one piece of tracker HTML, with optional CSS class and text.
function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

// Collect the combat details the tracker needs, hiding unseen combatants from players.
function prepareTrackerContext(combat, { includeCombatantControls = false } = {}) {
    if (!combat) return { combat: null, combatants: [] };

    const round = combat.round;
    const combatants = getCombatantsForDisplay(combat)
        .filter(combatant => game.user.isGM || combatant.visible)
        .map(combatant => ({
            id: combatant.id,
            name: combatant.name,
            initiative: combatant.initiative,
            action: getAction(combatant, round),
            hidden: combatant.hidden,
            isDefeated: combatant.isDefeated,
            canPing: combatant.sceneId === canvas.scene?.id && game.user.hasPermission("PING_CANVAS"),
        }));

    return {
        combat,
        round,
        phaseIndex: getPhaseIndex(combat),
        combatants,
        includeCombatantControls,
    };
}

// Turn the prepared combat data into the tracker shown to the GM or players.
function renderTracker(context) {
    const root = makeElement("section", "phased-combat");
    if (!context.combat) {
        root.append(makeElement("p", "phased-combat__empty", "Start a combat to use the tracker."));
        return root;
    }

    const { round, phaseIndex, combatants, includeCombatantControls } = context;
    const isGM = game.user.isGM;

    // Show which round and phase the group is currently playing.
    const header = makeElement("header", "phased-combat__header");
    header.append(
        makeElement("p", "phased-combat__round", `Round ${round}`),
        makeElement("h2", "phased-combat__phase", PHASES[phaseIndex])
    );
    root.append(header);

    if (!isGM) {
        root.append(makeElement("p", "phased-combat__notice", "The GM controls declarations and phase advancement."));
    }

    // Build one list row for each combatant, keeping the supplied initiative order.
    const combatantList = makeElement("ol", "phased-combat__combatants");
    const actionForPhase = ACTIONS.find(action => action.phase === phaseIndex);
    for (const combatant of combatants) {
        // Everyone can act in the first two phases; later phases match the declared action.
        const actsThisPhase = phaseIndex < 2 || combatant.action === actionForPhase?.value;

        // These classes let the CSS highlight active combatants and dim inactive ones.
        const rowClasses = [
            "combatant",
            "phased-combat__combatant",
            actsThisPhase ? "is-phase-active" : "",
            !actsThisPhase ? "is-phase-inactive" : "",
            combatant.hidden ? "hide" : "",
            combatant.isDefeated ? "defeated" : "",
        ].filter(Boolean).join(" ");
        const row = makeElement("li", rowClasses);
        row.dataset.combatantId = combatant.id;

        // Show the combatant's name and initiative. The GM can edit initiative in the
        // standard Combat Tracker; in the separate window, initiative is display-only.
        const rowHeader = makeElement("div", "phased-combat__combatant-header");
        rowHeader.append(makeElement("strong", "name phased-combat__name", combatant.name));

        const initiativeDisplay = makeElement("span", "phased-combat__initiative");
        if (Number.isFinite(combatant.initiative)) {
            // Only whole-number initiatives can be edited; other users just see the value.
            if (includeCombatantControls && isGM && Number.isInteger(combatant.initiative)) {
                const initiativeInput = makeElement("input", "initiative-input phased-combat__initiative-input");
                initiativeInput.type = "text";
                initiativeInput.inputMode = "numeric";
                initiativeInput.pattern = "^[+=\\-]?\\d*";
                initiativeInput.value = String(combatant.initiative);
                initiativeInput.setAttribute("aria-label", `Initiative for ${combatant.name}`);
                initiativeDisplay.append(initiativeInput);
            } else {
                initiativeDisplay.textContent = String(combatant.initiative);
            }
        } else {
            initiativeDisplay.textContent = "-";
        }
        rowHeader.append(initiativeDisplay);

        // Add the controls appropriate for this viewer: GMs can hide or defeat a combatant,
        // while players can pan to it. A ping button is shown when the user can ping it.
        if (includeCombatantControls) {
            const combatantControls = makeElement("div", "combatant-controls phased-combat__combatant-controls");
            if (isGM) {
                const hiddenButton = makeElement(
                    "button",
                    `inline-control combatant-control icon fa-solid fa-eye-slash${combatant.hidden ? " active" : ""}`
                );
                hiddenButton.type = "button";
                hiddenButton.dataset.action = "toggleHidden";
                hiddenButton.dataset.tooltip = "";
                hiddenButton.setAttribute("aria-label", combatant.hidden ? "Show combatant" : "Hide combatant");
                combatantControls.append(hiddenButton);

                const defeatedButton = makeElement(
                    "button",
                    `inline-control combatant-control icon fa-solid fa-skull${combatant.isDefeated ? " active" : ""}`
                );
                defeatedButton.type = "button";
                defeatedButton.dataset.action = "toggleDefeated";
                defeatedButton.dataset.tooltip = "";
                defeatedButton.setAttribute("aria-label", combatant.isDefeated ? "Unmark defeated" : "Mark defeated");
                combatantControls.append(defeatedButton);
            } else {
                const panButton = makeElement("button", "inline-control combatant-control icon fa-solid fa-arrows-to-eye");
                panButton.type = "button";
                panButton.dataset.action = "panToCombatant";
                panButton.dataset.tooltip = "";
                panButton.setAttribute("aria-label", "Pan to combatant");
                combatantControls.append(panButton);
            }

            if (combatant.canPing) {
                const pingButton = makeElement("button", "inline-control combatant-control icon fa-solid fa-bullseye-arrow");
                pingButton.type = "button";
                pingButton.dataset.action = "pingCombatant";
                pingButton.dataset.tooltip = "";
                pingButton.setAttribute("aria-label", "Ping combatant");
                combatantControls.append(pingButton);
            }
            rowHeader.append(combatantControls);
        }
        row.append(rowHeader);

        // Show the declared action. Only the GM can change it, and only during Declare Actions.
        const actionSelect = document.createElement("select");
        actionSelect.dataset.combatantId = combatant.id;
        actionSelect.disabled = !isGM || phaseIndex !== 0;
        actionSelect.add(new Option("Choose an action...", ""));
        for (const action of ACTIONS) {
            actionSelect.add(new Option(action.label, action.value));
        }
        actionSelect.value = combatant.action;
        row.append(actionSelect);
        combatantList.append(row);
    }

    // Explain why the list is empty instead of leaving a blank space.
    if (combatants.length === 0) {
        combatantList.append(makeElement("li", "phased-combat__empty", "Add combatants to the active combat."));
    }
    root.append(combatantList);

    // Only the GM gets phase controls. The separate window also has its own enemy
    // initiative button; the standard tracker uses Foundry's header button instead.
    if (isGM) {
        const controls = makeElement("footer", "phased-combat__controls");
        const nextButton = makeElement(
            "button",
            "primary",
            phaseIndex === PHASES.length - 1 ? "Finish Round" : "Next Phase"
        );
        nextButton.type = "button";
        nextButton.dataset.phaseAction = "next";
        // Require an action for everyone before allowing Declare Actions to end.
        nextButton.disabled = phaseIndex === 0 && !combatants.every(combatant =>
            ACTIONS.some(action => action.value === combatant.action)
        );
        controls.append(nextButton);
        if (!includeCombatantControls) {
            const setEnemyInitiativeButton = makeElement(
                "button",
                "phased-combat__enemy-initiative",
                "Set Enemy Initiative"
            );
            setEnemyInitiativeButton.type = "button";
            setEnemyInitiativeButton.dataset.phaseAction = "setEnemyInitiative";
            controls.append(setEnemyInitiativeButton);
        }
        root.append(controls);
    }

    return root;
}

// Check the dropdowns to see whether every combatant has a valid action selected.
function hasActionsForEveryCombatant(root, combat) {
    const selectedActions = new Map(
        Array.from(root.querySelectorAll("select[data-combatant-id]"), select => [
            select.dataset.combatantId,
            select.value,
        ])
    );
    return getCombatants(combat).every(combatant =>
        ACTIONS.some(action => action.value === selectedActions.get(combatant.id))
    );
}

// If you change a choice quickly, save changes in order so an older request can't
// overwrite your latest choice.
function queueActionSave(combat, combatant, action, round) {
    const key = `${combat.id}:${combatant.id}`;
    const previous = pendingActionSaves.get(key) ?? Promise.resolve();
    // A failed save is reported below; still let a newer choice try again.
    const save = previous.catch(() => {}).then(async () => {
        if (ACTIONS.some(option => option.value === action)) {
            await combatant.setFlag(MODULE_ID, ACTION_FLAG, { round, action });
        } else {
            await combatant.unsetFlag(MODULE_ID, ACTION_FLAG);
        }
    });

    pendingActionSaves.set(key, save);
    void save.then(
        () => {
            if (pendingActionSaves.get(key) === save) pendingActionSaves.delete(key);
        },
        () => {
            if (pendingActionSaves.get(key) === save) pendingActionSaves.delete(key);
        }
    );
    return save;
}

// Save every action currently selected in the GM's dropdowns.
async function saveActions(root, combat) {
    for (const select of root.querySelectorAll("select[data-combatant-id]")) {
        const combatant = combat.combatants.get(select.dataset.combatantId);
        if (combatant) {
            await queueActionSave(combat, combatant, select.value, combat.round);
        }
    }
}

// Save your choices before an initiative or phase change refreshes the tracker.
async function saveActionsIfDeclaring(root, combat) {
    if (getPhaseIndex(combat) === 0) await saveActions(root, combat);
}

// Handle the GM's controls: roll PCs and allies, set enemy initiative, or advance.
async function handlePhaseAction(action, root, combat, refresh) {
    if (!game.user.isGM || !combat || updatingCombats.has(combat.id)) return;

    // Rolling, changing initiative, and changing phases can refresh the tracker.
    // Keep GM actions from overlapping while one of those updates is in progress.
    updatingCombats.add(combat.id);
    try {
        if (action === "rollPCsAndAllies") {
            // Roll only unrolled friendly or neutral combatants that you own.
            // Foundry performs the roll, so its normal rules and chat messages still apply.
            const allies = getCombatants(combat).filter(combatant =>
                !isEnemy(combatant) && combatant.isOwner && combatant.initiative === null
            );
            if (allies.length === 0) {
                ui.notifications.info("No unrolled PCs or allies to roll.");
                return;
            }

            // Save declarations first in case rolling causes Foundry to redraw the tracker.
            await saveActionsIfDeclaring(root, combat);
            await combat.rollInitiative(allies.map(combatant => combatant.id));
            await refresh();
            return;
        }

        if (action === "setEnemyInitiative") {
            // Collect hostile combatants; the dialog will assign the same initiative to all.
            const enemies = getCombatants(combat).filter(isEnemy);
            if (enemies.length === 0) {
                ui.notifications.warn("No hostile combatants were found in this combat.");
                return;
            }

            // Prefill the dialog only when every enemy already has the same whole-number value.
            const currentInitiatives = enemies.map(combatant => combatant.initiative);
            const sharedInitiative = Number.isInteger(currentInitiatives[0])
                && currentInitiatives.every(initiative => initiative === currentInitiatives[0])
                ? currentInitiatives[0]
                : "";

            // Ask the GM for a whole-number initiative, reusing the shared value when possible.
            const formData = await foundry.applications.api.DialogV2.input({
                window: { title: "Set Enemy Initiative" },
                position: { width: 300 },
                content: `<div class="standard-form">
                    <div class="form-group inline slim">
                        <label for="phased-combat-enemy-initiative" style="white-space: nowrap;">Enemy Initiative</label>
                        <div class="form-fields">
                            <input id="phased-combat-enemy-initiative" name="initiative" type="number" step="1" value="${sharedInitiative}" required autofocus>
                        </div>
                    </div>
                </div>`,
                ok: { label: "Apply" },
            });
            // Closing the dialog cancels without changing anyone's initiative.
            if (!formData) return;

            // Convert the input to a number and reject blanks or fractional values.
            const rawInitiative = String(formData.initiative ?? "").trim();
            const initiative = Number(rawInitiative);
            if (!rawInitiative || !Number.isInteger(initiative)) {
                ui.notifications.warn("Enter a whole-number initiative for the enemies.");
                return;
            }

            // Save declarations before changing initiatives, since that can redraw the tracker.
            await saveActionsIfDeclaring(root, combat);

            // Update all enemies together, then show the new initiative in the tracker.
            await combat.updateEmbeddedDocuments("Combatant", enemies.map(combatant => ({
                _id: combatant.id,
                initiative,
            })));
            ui.notifications.info(`Set initiative to ${initiative} for ${enemies.length} enemies.`);
            await refresh();
            return;
        }

        // Ignore button actions that this function does not handle.
        if (action !== "next") return;
        const phaseIndex = getPhaseIndex(combat);
        if (phaseIndex === 0) {
            // Require an action for every combatant before leaving Declare Actions.
            if (!hasActionsForEveryCombatant(root, combat)) {
                ui.notifications.warn("Choose an action for every combatant before advancing.");
                return;
            }
            await saveActionsIfDeclaring(root, combat);
        }

        if (phaseIndex === PHASES.length - 1) {
            // Spells is the last phase: advance Foundry's round and clear this round's actions.
            await combat.nextRound();
            await Promise.all(getCombatants(combat).map(combatant =>
                combatant.unsetFlag(MODULE_ID, ACTION_FLAG)
            ));
            await combat.setFlag(MODULE_ID, PHASE_FLAG, {
                round: combat.round,
                phase: 0,
            });
            ui.notifications.info("Round advanced. Action declarations have been cleared.");
        } else {
            // Otherwise, stay in the same round and save the next phase number.
            await combat.setFlag(MODULE_ID, PHASE_FLAG, {
                round: combat.round,
                phase: phaseIndex + 1,
            });
        }

        // Redraw the tracker so everyone sees the updated phase or initiative.
        await refresh();
    } catch (error) {
        console.error(`${MODULE_ID} | Failed to update the phased combat tracker`, error);
        ui.notifications.error("Could not update the phased combat tracker. See the console for details.");
    } finally {
        updatingCombats.delete(combat.id);
    }
}

// Make the action dropdowns and phase buttons respond to your selections and clicks.
function bindPhaseActions(root, combat, refresh) {
    for (const row of root.querySelectorAll(".phased-combat__combatant.is-phase-inactive")) {
        const actionSelect = row.querySelector("select");
        if (actionSelect) {
            row.style.setProperty("--phase-inactive-text-color", getComputedStyle(actionSelect).color);
        }
    }

    const nextButton = root.querySelector('button[data-phase-action="next"]');
    if (nextButton && combat && getPhaseIndex(combat) === 0) {
        const updateNextButton = () => {
            nextButton.disabled = !hasActionsForEveryCombatant(root, combat);
        };
        for (const select of root.querySelectorAll("select[data-combatant-id]")) {
            select.addEventListener("change", () => {
                updateNextButton();
                const combatant = combat.combatants.get(select.dataset.combatantId);
                if (!combatant) return;

                // Save each choice now so players can see it before the phase changes.
                void queueActionSave(combat, combatant, select.value, combat.round).catch(error => {
                    console.error(`${MODULE_ID} | Failed to save an action declaration`, error);
                    ui.notifications.error("Could not save the action declaration. See the console for details.");
                });
            });
        }
        updateNextButton();
    }

    for (const button of root.querySelectorAll("button[data-phase-action]")) {
        button.addEventListener("click", () => {
            void handlePhaseAction(button.dataset.phaseAction, root, combat, refresh);
        });
    }
}

// Keep a header button's icon, but send its click to this module instead of Foundry.
function bindCombatHeaderAction(button, action, label, root, combat, refresh) {
    if (!button) return;

    button.dataset.action = action;
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", event => {
        // Stop Foundry from running the original Roll All or Roll NPC action.
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void handlePhaseAction(action, root, combat, refresh).finally(() => {
            button.disabled = false;
        });
    });
}

// This Foundry ApplicationV2 wrapper lets the same roster open in its own window.
class ShadowdarkPhaseTracker extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "shadowdark-phased-combat-tracker",
        classes: ["shadowdark-phased-combat"],
        window: {
            title: "Shadowdark Phased Combat",
            resizable: true,
        },
        position: {
            width: 760,
            height: 620,
        },
    };

    // Provide the current combat data before Foundry renders the window.
    async _prepareContext() {
        return prepareTrackerContext(game.combat);
    }

    // Build the tracker UI from that data.
    async _renderHTML(context) {
        return renderTracker(context);
    }

    // Put the new tracker UI into the window.
    _replaceHTML(result, content) {
        content.replaceChildren(result);
    }

    // Attach button and dropdown handlers after the window is rendered.
    async _onRender() {
        bindPhaseActions(this.element, game.combat, () => this.render());
    }
}

// Show the phased roster in Foundry's standard Combat Tracker.
function replaceCombatTracker(app, html) {
    if (game.system.id !== "shadowdark") return;

    const nativeTracker = html.querySelector(".combat-tracker");
    if (!nativeTracker) return;

    const combat = app.viewed;
    const content = renderTracker(prepareTrackerContext(combat, { includeCombatantControls: true }));
    const host = makeElement("li", "phased-combat-host");
    host.append(content);
    // Keep encounter setup and start/end controls; replace only the combatant list.
    nativeTracker.replaceChildren(host);

    // The phased buttons advance combat instead of Foundry's normal turn navigation.
    for (const button of html.querySelectorAll(".combat-controls [data-action]")) {
        if (["previousRound", "previousTurn", "nextTurn", "nextRound"].includes(button.dataset.action)) {
            button.remove();
        }
    }

    bindCombatHeaderAction(
        html.querySelector('.encounter-controls [data-action="rollAll"]'),
        "rollPCsAndAllies",
        "Roll PCs & Allies",
        content,
        combat,
        () => app.render()
    );
    bindCombatHeaderAction(
        html.querySelector('.encounter-controls [data-action="rollNPC"]'),
        "setEnemyInitiative",
        "Set Enemy Initiative",
        content,
        combat,
        () => app.render()
    );

    bindPhaseActions(content, combat, () => app.render());
}

// Open the optional separate tracker window, if you use it.
async function openTracker() {
    if (game.system.id !== "shadowdark") {
        ui.notifications.warn("Shadowdark Phased Combat can only be used with the Shadowdark system.");
        return;
    }

    tracker ??= new ShadowdarkPhaseTracker();
    await tracker.render({ force: true });
}

Hooks.on("renderCombatTracker", replaceCombatTracker);

// Make the window opener available to macros and keep that window up to date.
Hooks.once("ready", () => {
    const module = game.modules.get(MODULE_ID);
    module.api = { open: openTracker };

    // Refresh the separate window when combatants or the round change.
    const refresh = combatId => {
        if (combatId === game.combat?.id && tracker?.rendered && !updatingCombats.has(combatId)) {
            tracker.render();
        }
    };

    Hooks.on("updateCombat", combat => refresh(combat.id));
    Hooks.on("createCombatant", combatant => refresh(combatant.parent?.id));
    Hooks.on("updateCombatant", combatant => refresh(combatant.parent?.id));
    Hooks.on("deleteCombatant", combatant => refresh(combatant.parent?.id));
});
