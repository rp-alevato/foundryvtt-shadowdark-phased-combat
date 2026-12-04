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

function getCombatants(combat) {
    if (Array.isArray(combat.turns)) return combat.turns;
    return Array.from(combat.combatants ?? []);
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

function makeElement(tag, className, text) {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
}

class ShadowdarkPhaseTracker extends foundry.applications.api.ApplicationV2 {
    _isUpdating = false;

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
        const combat = game.combat;
        if (!combat) return { combat: null, combatants: [] };

        const round = combat.round;
        const combatants = getCombatants(combat).map(combatant => ({
            id: combatant.id,
            name: combatant.name,
            initiative: combatant.initiative,
            action: getAction(combatant, round),
        }));

        return {
            combat,
            round,
            phaseIndex: getPhaseIndex(combat),
            combatants,
        };
    }

    async _renderHTML(context) {
        const root = makeElement("section", "phased-combat");
        if (!context.combat) {
            root.append(makeElement("p", "phased-combat__empty", "Start a combat to use the tracker."));
            return root;
        }

        const { combat, round, phaseIndex, combatants } = context;
        const isGM = game.user.isGM;
        const currentPhase = PHASES[phaseIndex];
        const header = makeElement("header", "phased-combat__header");
        header.append(
            makeElement("p", "phased-combat__round", `Round ${round}`),
            makeElement("h2", "phased-combat__phase", currentPhase),
            makeElement("p", "phased-combat__phase-count", `Phase ${phaseIndex + 1} of ${PHASES.length}`)
        );
        root.append(header);

        const phaseList = makeElement("ol", "phased-combat__phases");
        for (const [index, phase] of PHASES.entries()) {
            const item = makeElement("li", index === phaseIndex ? "is-current" : "", phase);
            phaseList.append(item);
        }
        root.append(phaseList);

        if (!isGM) {
            root.append(makeElement("p", "phased-combat__notice", "The GM controls declarations and phase advancement."));
        }

        const table = makeElement("table", "phased-combat__table");
        const head = document.createElement("thead");
        const headerRow = document.createElement("tr");
        for (const label of ["Combatant", "Initiative", "Declared action", "This phase"]) {
            headerRow.append(makeElement("th", "", label));
        }
        head.append(headerRow);
        table.append(head);

        const body = document.createElement("tbody");
        for (const combatant of combatants) {
            const row = document.createElement("tr");
            row.append(makeElement("td", "phased-combat__name", combatant.name));
            row.append(makeElement(
                "td",
                "phased-combat__initiative",
                combatant.initiative === null || combatant.initiative === undefined
                    ? "-"
                    : String(combatant.initiative)
            ));

            const actionCell = document.createElement("td");
            const actionSelect = document.createElement("select");
            actionSelect.dataset.combatantId = combatant.id;
            actionSelect.disabled = !isGM || phaseIndex !== 0;
            const emptyOption = new Option("Choose an action...", "");
            actionSelect.add(emptyOption);
            for (const action of ACTIONS) {
                actionSelect.add(new Option(action.label, action.value));
            }
            actionSelect.value = combatant.action;
            actionCell.append(actionSelect);
            row.append(actionCell);

            let status;
            if (phaseIndex === 0) status = "Declare an action";
            else if (phaseIndex === 1) status = "Can move";
            else {
                const action = ACTIONS.find(candidate => candidate.phase === phaseIndex);
                status = combatant.action === action?.value
                    ? "Acts this phase"
                    : "Not selected for this phase";
            }
            row.append(makeElement("td", "phased-combat__status", status));
            body.append(row);
        }
        table.append(body);
        root.append(table);

        if (combatants.length === 0) {
            root.append(makeElement("p", "phased-combat__empty", "Add combatants to the active combat."));
        }

        if (isGM) {
            const controls = makeElement("footer", "phased-combat__controls");
            if (phaseIndex === 0) {
                const saveButton = makeElement("button", "", "Save Actions");
                saveButton.type = "button";
                saveButton.dataset.action = "save";
                controls.append(saveButton);
            }

            const nextButton = makeElement(
                "button",
                "primary",
                phaseIndex === PHASES.length - 1 ? "Finish Round" : "Next Phase"
            );
            nextButton.type = "button";
            nextButton.dataset.action = "next";
            controls.append(nextButton);
            root.append(controls);
        }

        return root;
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result);
    }

    async _onRender() {
        for (const button of this.element.querySelectorAll("button[data-action]")) {
            button.addEventListener("click", () => this.#handleAction(button.dataset.action));
        }
    }

    async #saveActions() {
        const combat = game.combat;
        const selects = this.element.querySelectorAll("select[data-combatant-id]");
        for (const select of selects) {
            const combatant = combat.combatants.get(select.dataset.combatantId);
            if (!combatant) continue;

            if (ACTIONS.some(action => action.value === select.value)) {
                await combatant.setFlag(MODULE_ID, ACTION_FLAG, {
                    round: combat.round,
                    action: select.value,
                });
            } else {
                await combatant.unsetFlag(MODULE_ID, ACTION_FLAG);
            }
        }
    }

    async #handleAction(action) {
        const combat = game.combat;
        if (!game.user.isGM || !combat || this._isUpdating) return;

        this._isUpdating = true;
        try {
            if (action === "save") {
                if (getPhaseIndex(combat) !== 0) return;
                await this.#saveActions();
                ui.notifications.info("Action declarations saved.");
                await this.render();
                return;
            }

            if (action !== "next") return;
            const phaseIndex = getPhaseIndex(combat);
            if (phaseIndex === 0) await this.#saveActions();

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

            await this.render();
        } catch (error) {
            console.error(`${MODULE_ID} | Failed to update the phased combat tracker`, error);
            ui.notifications.error("Could not update the phased combat tracker. See the console for details.");
        } finally {
            this._isUpdating = false;
        }
    }
}

async function openTracker() {
    if (game.system.id !== "shadowdark") {
        ui.notifications.warn("Shadowdark Phased Combat can only be used with the Shadowdark system.");
        return;
    }

    tracker ??= new ShadowdarkPhaseTracker();
    await tracker.render({ force: true });
}

Hooks.once("ready", () => {
    const module = game.modules.get(MODULE_ID);
    module.api = { open: openTracker };

    const refresh = combatId => {
        if (combatId === game.combat?.id && tracker?.rendered && !tracker._isUpdating) {
            tracker.render();
        }
    };

    Hooks.on("updateCombat", combat => refresh(combat.id));
    Hooks.on("createCombatant", combatant => refresh(combatant.parent?.id));
    Hooks.on("updateCombatant", combatant => refresh(combatant.parent?.id));
    Hooks.on("deleteCombatant", combatant => refresh(combatant.parent?.id));
});
