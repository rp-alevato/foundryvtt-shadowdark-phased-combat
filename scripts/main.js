const MODULE_ID = "shadowdark-phased-combat";
const PHASE_FLAG = "phaseState";
const ACTION_FLAG = "declaredAction";

const PHASES = [
    "Declare Actions",
    "Movement",
    "Ranged Attacks",
    "Melee Attacks",
    "Other",
    "Spells",
];

const ACTIONS = [
    { value: "ranged", label: "Ranged Attacks", phase: 2 },
    { value: "melee", label: "Melee Attacks", phase: 3 },
    { value: "other", label: "Other", phase: 4 },
    { value: "spells", label: "Spells", phase: 5 },
];

let tracker;
const updatingCombats = new Set();
const pendingActionSaves = new Map();

function getCombatants(combat) {
    if (Array.isArray(combat.turns)) return combat.turns;
    return Array.from(combat.combatants ?? []);
}

function getCombatantsForDisplay(combat) {
    const combatants = [...getCombatants(combat)];
    for (let start = 0; start < combatants.length;) {
        const initiative = combatants[start].initiative;
        if (!Number.isFinite(initiative)) {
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

function getPhaseIndex(combat) {
    const state = combat.getFlag(MODULE_ID, PHASE_FLAG);
    if (!state || state.round !== combat.round || !Number.isInteger(state.phase)) return 0;
    return Math.min(Math.max(state.phase, 0), PHASES.length - 1);
}

function getAction(combatant, round) {
    const state = combatant.getFlag(MODULE_ID, ACTION_FLAG);
    return state?.round === round ? state.action : "";
}

function isEnemy(combatant) {
    return combatant.token?.disposition === CONST.TOKEN_DISPOSITIONS.HOSTILE;
}

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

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
            isEnemy: isEnemy(combatant),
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

function renderTracker(context) {
    const root = makeElement("section", "phased-combat");
    if (!context.combat) {
        root.append(makeElement("p", "phased-combat__empty", "Start a combat to use the tracker."));
        return root;
    }

    const { round, phaseIndex, combatants, includeCombatantControls } = context;
    const isGM = game.user.isGM;
    const header = makeElement("header", "phased-combat__header");
    header.append(
        makeElement("p", "phased-combat__round", `Round ${round}`),
        makeElement("h2", "phased-combat__phase", PHASES[phaseIndex])
    );
    root.append(header);

    if (!isGM) {
        root.append(makeElement("p", "phased-combat__notice", "The GM controls declarations and phase advancement."));
    }

    const combatantList = makeElement("ol", "phased-combat__combatants");
    for (const combatant of combatants) {
        const actionForPhase = ACTIONS.find(action => action.phase === phaseIndex);
        const actsThisPhase = phaseIndex < 2 || combatant.action === actionForPhase?.value;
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

        const rowHeader = makeElement("div", "phased-combat__combatant-header");
        rowHeader.append(makeElement("strong", "name phased-combat__name", combatant.name));

        const initiativeDisplay = makeElement("span", "phased-combat__initiative");
        if (Number.isFinite(combatant.initiative)) {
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
    if (combatants.length === 0) {
        combatantList.append(makeElement("li", "phased-combat__empty", "Add combatants to the active combat."));
    }
    root.append(combatantList);

    if (isGM) {
        const controls = makeElement("footer", "phased-combat__controls");
        const nextButton = makeElement(
            "button",
            "primary",
            phaseIndex === PHASES.length - 1 ? "Finish Round" : "Next Phase"
        );
        nextButton.type = "button";
        nextButton.dataset.phaseAction = "next";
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

function queueActionSave(combat, combatant, action, round) {
    const key = `${combat.id}:${combatant.id}`;
    const previous = pendingActionSaves.get(key) ?? Promise.resolve();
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

async function saveActions(root, combat) {
    for (const select of root.querySelectorAll("select[data-combatant-id]")) {
        const combatant = combat.combatants.get(select.dataset.combatantId);
        if (combatant) {
            await queueActionSave(combat, combatant, select.value, combat.round);
        }
    }
}

async function handlePhaseAction(action, root, combat, refresh) {
    if (!game.user.isGM || !combat || updatingCombats.has(combat.id)) return;

    updatingCombats.add(combat.id);
    try {
        if (action === "rollPCsAndAllies") {
            const allies = getCombatants(combat).filter(combatant =>
                !isEnemy(combatant) && combatant.isOwner && combatant.initiative === null
            );
            if (allies.length === 0) {
                ui.notifications.info("No unrolled PCs or allies to roll.");
                return;
            }

            if (getPhaseIndex(combat) === 0) {
                await saveActions(root, combat);
            }
            await combat.rollInitiative(allies.map(combatant => combatant.id));
            await refresh();
            return;
        }

        if (action === "setEnemyInitiative") {
            const enemies = getCombatants(combat).filter(isEnemy);
            if (enemies.length === 0) {
                ui.notifications.warn("No hostile combatants were found in this combat.");
                return;
            }

            const currentInitiatives = enemies.map(combatant => combatant.initiative);
            const sharedInitiative = Number.isInteger(currentInitiatives[0])
                && currentInitiatives.every(initiative => initiative === currentInitiatives[0])
                ? currentInitiatives[0]
                : "";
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
            if (!formData) return;

            const rawInitiative = String(formData.initiative ?? "").trim();
            const initiative = Number(rawInitiative);
            if (!rawInitiative || !Number.isInteger(initiative)) {
                ui.notifications.warn("Enter a whole-number initiative for the enemies.");
                return;
            }

            if (getPhaseIndex(combat) === 0) {
                await saveActions(root, combat);
            }

            await combat.updateEmbeddedDocuments("Combatant", enemies.map(combatant => ({
                _id: combatant.id,
                initiative,
            })));
            ui.notifications.info(`Set initiative to ${initiative} for ${enemies.length} enemies.`);
            await refresh();
            return;
        }

        if (action !== "next") return;
        const phaseIndex = getPhaseIndex(combat);
        if (phaseIndex === 0) {
            if (!hasActionsForEveryCombatant(root, combat)) {
                ui.notifications.warn("Choose an action for every combatant before advancing.");
                return;
            }
            await saveActions(root, combat);
        }

        if (phaseIndex === PHASES.length - 1) {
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
            await combat.setFlag(MODULE_ID, PHASE_FLAG, {
                round: combat.round,
                phase: phaseIndex + 1,
            });
        }

        await refresh();
    } catch (error) {
        console.error(`${MODULE_ID} | Failed to update the phased combat tracker`, error);
        ui.notifications.error("Could not update the phased combat tracker. See the console for details.");
    } finally {
        updatingCombats.delete(combat.id);
    }
}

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

function bindCombatHeaderAction(button, action, label, root, combat, refresh) {
    if (!button) return;

    button.dataset.action = action;
    button.dataset.tooltip = label;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", event => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void handlePhaseAction(action, root, combat, refresh).finally(() => {
            button.disabled = false;
        });
    });
}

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

    async _prepareContext() {
        return prepareTrackerContext(game.combat);
    }

    async _renderHTML(context) {
        return renderTracker(context);
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result);
    }

    async _onRender() {
        bindPhaseActions(this.element, game.combat, () => this.render());
    }
}

function replaceCombatTracker(app, html) {
    if (game.system.id !== "shadowdark") return;

    const nativeTracker = html.querySelector(".combat-tracker");
    if (!nativeTracker) return;

    const combat = app.viewed;
    const content = renderTracker(prepareTrackerContext(combat, { includeCombatantControls: true }));
    const host = makeElement("li", "phased-combat-host");
    host.append(content);
    nativeTracker.replaceChildren(host);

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

async function openTracker() {
    if (game.system.id !== "shadowdark") {
        ui.notifications.warn("Shadowdark Phased Combat can only be used with the Shadowdark system.");
        return;
    }

    tracker ??= new ShadowdarkPhaseTracker();
    await tracker.render({ force: true });
}

Hooks.on("renderCombatTracker", replaceCombatTracker);

Hooks.once("ready", () => {
    const module = game.modules.get(MODULE_ID);
    module.api = { open: openTracker };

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
