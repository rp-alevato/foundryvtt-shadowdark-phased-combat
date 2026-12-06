if (!game.user.isGM) {
    ui.notifications.warn("Only a GM can use the Death Timer Tracker.");
    return;
}

const MODULE_ID = "shadowdark-phased-combat";
const FLAG_KEY = "deathTimers";
const APP_KEY = "__shadowdarkPhasedCombatDeathTimerTracker";
const APP_VERSION = 4;

function getTimers() {
    const timers = game.user.getFlag(MODULE_ID, FLAG_KEY) ?? [];
    if (!Array.isArray(timers) || timers.some(timer =>
        typeof timer?.id !== "string"
        || typeof timer.name !== "string"
        || !Number.isInteger(timer.rounds)
        || timer.rounds < 0
        || (timer.actorId != null && typeof timer.actorId !== "string")
        || (timer.medicDC != null && (!Number.isSafeInteger(timer.medicDC) || timer.medicDC < 0))
    )) {
        ui.notifications.error("The saved Death Timer Tracker data is invalid.");
        return null;
    }
    return timers.map(timer => ({
        id: timer.id,
        actorId: typeof timer.actorId === "string" ? timer.actorId : "",
        name: timer.name,
        rounds: timer.rounds,
        medicDC: timer.medicDC ?? null,
    }));
}

function getCharacters() {
    return game.actors.contents
        .filter(actor => actor.type === "Player")
        .sort((left, right) => left.name.localeCompare(right.name));
}

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
    })[character]);
}

class DeathTimerTracker extends foundry.applications.api.ApplicationV2 {
    static DEFAULT_OPTIONS = {
        id: "shadowdark-death-timer-tracker",
        window: {
            title: "Death Timer Tracker",
            resizable: true,
        },
        position: {
            width: 480,
            height: "auto",
        },
    };

    async _prepareContext() {
        return { timers: getTimers(), characters: getCharacters() };
    }

    async _renderHTML({ timers, characters }) {
        const root = document.createElement("section");
        root.style.cssText = "display:flex;flex-direction:column;gap:.35rem;padding:.4rem";

        if (!timers) {
            root.innerHTML = "<p>The saved timer data could not be loaded.</p>";
            return root;
        }

        const characterOptions = characters.length
            ? `<option value="" disabled selected>Select a character</option>
                ${characters.map(actor => `<option value="${escapeHTML(actor.id)}">${escapeHTML(actor.name)}</option>`).join("")}`
            : `<option value="" disabled selected>No player characters found</option>`;
        const rows = timers.length
            ? timers.map(timer => {
                const expired = timer.rounds === 0;
                const actorName = game.actors.get(timer.actorId)?.name ?? timer.name;
                return `<tr style="border-top:1px solid var(--color-border-light-2)">
                    <td style="padding:.25rem .2rem;text-align:left !important;overflow-wrap:anywhere">${escapeHTML(actorName)}</td>
                    <td style="padding:.25rem .2rem;text-align:center !important">${timer.medicDC ?? "—"}</td>
                    <td style="padding:.25rem .2rem;text-align:center !important;white-space:nowrap">
                        <div style="display:flex;align-items:center;justify-content:center;gap:.25rem;width:100%">
                            ${expired ? "<span>DEAD</span>" : `<span>${timer.rounds}</span>`}
                        </div>
                    </td>
                    <td style="padding:.25rem .2rem;text-align:center !important">
                        <div style="display:flex;justify-content:center">
                            <button type="button" data-action="remove" data-timer-id="${escapeHTML(timer.id)}" aria-label="Remove ${escapeHTML(actorName)}" style="width:auto;margin:0">Remove</button>
                        </div>
                    </td>
                </tr>`;
            }).join("")
            : `<tr><td colspan="4" style="padding:.25rem 0;opacity:.8">No timers yet. Add one above.</td></tr>`;

        root.innerHTML = `<form data-action="add" style="display:grid;grid-template-columns:minmax(0,1fr) 4.5rem 9rem;align-items:end">
                <label style="min-width:0;padding:.25rem .2rem">Character
                    <select name="actorId" required style="width:100%">${characterOptions}</select>
                </label>
                <label style="padding:.25rem .2rem;text-align:center">Stabil. DC
                    <input name="medicDC" type="number" min="0" step="1" required style="box-sizing:border-box;width:100%;text-align:center">
                </label>
                <div style="display:flex;flex-direction:column;gap:.2rem;padding:.25rem .2rem">
                    <button type="submit" data-roll-method="d3" style="width:100%;margin:0" ${characters.length ? "" : "disabled"}>Roll 1d3</button>
                    <button type="submit" data-roll-method="con" style="width:100%;margin:0" ${characters.length ? "" : "disabled"}>Roll 1d4 + CON</button>
                </div>
            </form>`;
        root.insertAdjacentHTML("beforeend", `<table style="width:100%;table-layout:fixed;border-collapse:collapse;text-align:left">
                <colgroup>
                    <col>
                    <col style="width:4.5rem">
                    <col style="width:4.5rem">
                    <col style="width:5.5rem">
                </colgroup>
                <thead>
                    <tr>
                        <th style="padding:.25rem .2rem;text-align:left !important">Character</th>
                        <th style="padding:.25rem .2rem;text-align:center !important" title="Stabilization DC">Stabil. DC</th>
                        <th style="padding:.25rem .2rem;text-align:center !important" title="Combat rounds remaining">Rounds</th>
                        <th style="padding:.25rem .2rem;text-align:center !important">Actions</th>
                    </tr>
                </thead>
                <tbody>${rows}</tbody>
            </table>
            <button type="button" data-action="tick" style="align-self:flex-end">Tick Timers</button>`);

        return root;
    }

    _replaceHTML(result, content) {
        content.replaceChildren(result);
    }

    async _onRender() {
        this.element.querySelector('[data-action="tick"]')?.addEventListener("click", async () => {
            const timers = getTimers();
            if (!timers) return;
            const tickedTimers = timers.filter(timer => timer.rounds > 0);
            tickedTimers.forEach(timer => timer.rounds--);
            await game.user.setFlag(MODULE_ID, FLAG_KEY, timers);
            await this.render();
            ui.notifications.info(tickedTimers.length
                ? `Ticked ${tickedTimers.length} timer${tickedTimers.length === 1 ? "" : "s"}.`
                : "There are no unexpired timers to tick.");
        });

        this.element.querySelector('[data-action="add"]')?.addEventListener("submit", async event => {
            event.preventDefault();
            const form = event.currentTarget;
            const rollMethod = event.submitter?.dataset.rollMethod;
            const actorId = form.elements.actorId.value;
            const medicDCValue = form.elements.medicDC.value.trim();
            const medicDC = Number(medicDCValue);
            const actor = game.actors.get(actorId);
            if (!actor || actor.type !== "Player" || !medicDCValue
                || !Number.isSafeInteger(medicDC)
                || medicDC < 0
                || !["con", "d3"].includes(rollMethod)
            ) {
                ui.notifications.warn("Select a character, enter a valid Stabil. DC, and choose a roll.");
                return;
            }

            let formula = "1d3";
            let rollData = {};
            let rollLabel = "1d3";
            if (rollMethod === "con") {
                const conMod = actor.system.abilities.con.mod;
                if (!Number.isFinite(conMod)) {
                    ui.notifications.error(`Could not read the CON modifier for ${actor.name}.`);
                    return;
                }
                formula = "1d4 + @con";
                rollData = { con: conMod };
                rollLabel = `1d4 + CON (${conMod >= 0 ? "+" : ""}${conMod})`;
            }
            const roll = await new Roll(formula, rollData).evaluate();
            if (!Number.isFinite(roll.total)) {
                ui.notifications.error("The rounds roll did not produce a valid total.");
                return;
            }
            const rounds = Math.max(1, Math.floor(roll.total));
            const timers = getTimers();
            if (!timers) return;
            timers.push({
                id: foundry.utils.randomID(),
                actorId: actor.id,
                name: actor.name,
                rounds,
                medicDC,
            });
            await game.user.setFlag(MODULE_ID, FLAG_KEY, timers);
            await this.render();
            ui.notifications.info(`Added ${rounds} round${rounds === 1 ? "" : "s"} for ${actor.name} (${rollLabel}).`);
        });

        this.element.querySelectorAll('[data-action="remove"]').forEach(button => {
            button.addEventListener("click", async () => {
                const timers = getTimers();
                if (!timers) return;
                const index = timers.findIndex(timer => timer.id === button.dataset.timerId);
                if (index < 0) {
                    ui.notifications.warn("That timer no longer exists.");
                    return;
                }

                const [removed] = timers.splice(index, 1);
                await game.user.setFlag(MODULE_ID, FLAG_KEY, timers);
                ui.notifications.info(`Removed the timer for ${removed.name}.`);
                await this.render();
            });
        });
    }
}

if (globalThis[APP_KEY]?.macroVersion !== APP_VERSION) {
    await globalThis[APP_KEY]?.close();
    globalThis[APP_KEY] = new DeathTimerTracker();
    globalThis[APP_KEY].macroVersion = APP_VERSION;
}
await globalThis[APP_KEY].render({ force: true });
