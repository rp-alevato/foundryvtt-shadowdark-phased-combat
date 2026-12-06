const ROUND_NUMBER_FLAG = "roundNumber";

(async () => {
	if (!game.user.isGM) {
		ui.notifications.error("Only a GM can advance world time.");
		return;
	}

	const config = scope?.advanceRoundConfig;
	if (!config) {
		ui.notifications.error("Advance Round must be run through the Advance Round Launcher.");
		return;
	}

	const ROUND_SECONDS = config?.roundSeconds;
	const JOURNAL_PAGE_NAME = config?.journalPageName;
	const TABLE_ROLLS = config?.tableRolls;
	const JOURNAL_FOLDER_NAME = config?.journalFolderName;
	if (!Number.isInteger(ROUND_SECONDS) || ROUND_SECONDS < 1) {
		ui.notifications.error("Set a positive whole number of seconds in the Advance Round Launcher.");
		return;
	}
	if (typeof JOURNAL_PAGE_NAME !== "string" || !JOURNAL_PAGE_NAME.trim()) {
		ui.notifications.error("Set a Journal page name in the Advance Round Launcher.");
		return;
	}
	if (!Array.isArray(TABLE_ROLLS) || TABLE_ROLLS.length !== 4 || TABLE_ROLLS.some(entry => (
		typeof entry?.label !== "string"
		|| !Array.isArray(entry.uuids)
		|| entry.uuids.some(uuid => typeof uuid !== "string")
	))) {
		ui.notifications.error("Advance Round must be run through the Advance Round Launcher.");
		return;
	}
	if (typeof JOURNAL_FOLDER_NAME !== "string" || !JOURNAL_FOLDER_NAME.trim()) {
		ui.notifications.error("Set a Journal folder name in the Advance Round Launcher.");
		return;
	}

	const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
		"&": "&amp;",
		"<": "&lt;",
		">": "&gt;",
		"\"": "&quot;",
		"'": "&#39;",
	})[character]);

	const loadTables = async (uuids, listName) => {
		const configuredUuids = uuids.map(uuid => uuid.trim()).filter(Boolean);
		const tables = configuredUuids.length
			? await Promise.all(configuredUuids.map(uuid => fromUuid(uuid)))
			: game.tables.contents;

		const invalidTable = tables.find(table => table?.documentName !== "RollTable");
		if (invalidTable) {
			ui.notifications.error(`${listName} contains a missing UUID or a document that is not a RollTable.`);
			return null;
		}

		return tables.sort((a, b) => a.name.localeCompare(b.name));
	};

	const matchingFolders = game.folders.contents.filter(folder => (
		folder.type === "JournalEntry" && folder.name === JOURNAL_FOLDER_NAME
	));
	if (matchingFolders.length !== 1) {
		ui.notifications.error(matchingFolders.length
			? `More than one Journal folder is named "${JOURNAL_FOLDER_NAME}". Use a unique folder name.`
			: `No Journal folder is named "${JOURNAL_FOLDER_NAME}".`);
		return;
	}

	const journals = game.journal.contents
		.filter(journal => journal.folder?.id === matchingFolders[0].id)
		.sort((a, b) => a.name.localeCompare(b.name));
	if (!journals.length) {
		ui.notifications.error(`The Journal folder "${JOURNAL_FOLDER_NAME}" contains no Journals.`);
		return;
	}

	const tableRolls = await Promise.all(TABLE_ROLLS.map(async ({label, uuids}) => ({
		label,
		tables: await loadTables(uuids, label),
	})));
	if (tableRolls.some(({tables}) => !tables)) return;

	const emptyRoll = tableRolls.find(({tables}) => !tables.length);
	if (emptyRoll) {
		ui.notifications.error(`Add world RollTables or configure UUIDs for "${emptyRoll.label}".`);
		return;
	}

	const makeOptions = tables => `<option value="">—</option>${tables.map((table, index) => (
		`<option value="${index}">${escapeHtml(table.name)}</option>`
	)).join("")}`;
	const makeSelectRow = (label, name, options) => `
		<div class="form-group" style="display:flex;align-items:center;gap:.5rem;width:min(100%,320px);margin:0 auto">
			<label style="flex:0 0 90px;margin:0;text-align:left">${escapeHtml(label)}</label>
			<select name="${name}" style="flex:1;min-width:0">${options}</select>
		</div>
	`;
	const formContent = tableRolls.map(({label, tables}, index) => (
		makeSelectRow(label, `roll-${index}`, makeOptions(tables))
	)).join("");
	const journalOptions = journals.map((journal, index) => (
		`<option value="${index}">${escapeHtml(journal.name)}</option>`
	)).join("");
	const journalRow = makeSelectRow("Log Journal", "journal", journalOptions);

	let resolveSelection;
	const selectionPromise = new Promise(resolve => {
		resolveSelection = resolve;
	});

	class AdvanceRoundApplication extends foundry.applications.api.ApplicationV2 {
		static DEFAULT_OPTIONS = {
			id: "advance-round-application",
			window: {
				title: "End Current Round",
				resizable: true,
			},
			position: {
				width: 520,
				height: "auto",
			},
		};

		constructor() {
			super();
			this.selectionResolved = false;
			this.resolveSelection = resolveSelection;
		}

		async _renderHTML() {
			const form = document.createElement("form");
			form.className = "standard-form";
			form.style.cssText = "display:flex;flex-direction:column;gap:.6rem;padding:.5rem";
			form.innerHTML = `
				<section style="display:flex;flex-direction:column;gap:.4rem">
					<h2 style="margin:0;text-align:center">World Events</h2>
					<div style="display:flex;flex-direction:column;gap:.35rem">${formContent}</div>
				</section>
				<section style="display:flex;flex-direction:column;gap:.4rem">
					<h2 style="margin:0;text-align:center">Round Log</h2>
					${journalRow}
					<textarea name="round-notes" rows="4" placeholder="Notes for this round" style="width:100%;min-width:0;min-height:80px;resize:vertical"></textarea>
				</section>
				<footer style="display:flex;justify-content:flex-end;gap:.5rem">
					<button type="button" data-action="cancel">Cancel</button>
					<button type="submit" class="primary" data-action="advance">Log, Roll and Advance</button>
				</footer>`;
			return form;
		}

		_replaceHTML(result, content) {
			content.replaceChildren(result);
		}

		_onRender() {
			this.element.querySelector("form")?.addEventListener("submit", async event => {
				event.preventDefault();
				const form = this.element.querySelector("form");
				this.resolveSelection({
					tableIndices: Array.from(
						form.querySelectorAll('select[name^="roll-"]'),
						select => select.value === "" ? null : Number(select.value),
					),
					journalIndex: Number(form.querySelector('[name="journal"]').value),
					notes: form.querySelector('[name="round-notes"]').value.trim(),
				});
				this.selectionResolved = true;
				await this.close();
			});

			this.element.querySelector('[data-action="cancel"]')?.addEventListener("click", async () => {
				this.resolveSelection(null);
				this.selectionResolved = true;
				await this.close();
			});
		}

		async close(options) {
			if (!this.selectionResolved) {
				this.selectionResolved = true;
				this.resolveSelection(null);
			}
			return super.close(options);
		}
	}

	const selectionDialog = new AdvanceRoundApplication();
	await selectionDialog.render({force: true});
	const selection = await selectionPromise;

	if (!selection) return;

	const selectedTables = selection.tableIndices.map((tableIndex, rollIndex) => (
		tableIndex === null ? null : tableRolls[rollIndex]?.tables[tableIndex]
	));
	const selectedJournal = journals[selection.journalIndex];
	const hasInvalidTableSelection = selection.tableIndices.some((tableIndex, rollIndex) => (
		tableIndex !== null && (!Number.isInteger(tableIndex) || !selectedTables[rollIndex])
	));
	if (selectedTables.length !== tableRolls.length || hasInvalidTableSelection || !selectedJournal) {
		ui.notifications.error("A selected RollTable or Journal could not be found.");
		return;
	}
	if (!selection.notes) {
		ui.notifications.error("Enter round notes before advancing.");
		return;
	}

	const existingPage = selectedJournal.pages.contents.find(page => page.name === JOURNAL_PAGE_NAME);
	if (existingPage && existingPage.type !== "text") {
		ui.notifications.error(`The "${JOURNAL_PAGE_NAME}" page must be a text page.`);
		return;
	}
	const storedRound = Number(selectedJournal.getFlag("world", ROUND_NUMBER_FLAG) ?? 0);
	if (!Number.isSafeInteger(storedRound) || storedRound < 0) {
		ui.notifications.error("The Journal's saved round number is invalid.");
		return;
	}
	const roundNumber = storedRound + 1;
	const logPage = existingPage ?? (await selectedJournal.createEmbeddedDocuments("JournalEntryPage", [{
		name: JOURNAL_PAGE_NAME,
		type: "text",
		text: {content: ""},
	}]))[0];
	if (!logPage) {
		ui.notifications.error(`Could not create the "${JOURNAL_PAGE_NAME}" page.`);
		return;
	}

	await game.time.advance(ROUND_SECONDS);
	const notesHtml = escapeHtml(selection.notes).replace(/\r?\n/g, "<br>");
	const roundEntry = `<h1>Round ${roundNumber}</h1><p>${notesHtml}</p>`;
	const existingContent = logPage.text.content ?? "";
	await logPage.update({
		"text.content": `${existingContent}${existingContent ? "\n" : ""}${roundEntry}`,
	});
	await selectedJournal.setFlag("world", ROUND_NUMBER_FLAG, roundNumber);

	for (const table of selectedTables) {
		if (table) await table.draw({displayChat: true});
	}
})();