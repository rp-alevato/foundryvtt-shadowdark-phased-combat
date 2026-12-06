// Edit these values in the world copy of this launcher.
const ROUND_SECONDS = 600;
const JOURNAL_PAGE_NAME = "Round Log";

const ADVANCE_ROUND_CONFIG = {
	roundSeconds: ROUND_SECONDS,
	journalPageName: JOURNAL_PAGE_NAME,
	journalFolderName: "Campaign Log",
	tableRolls: [
		{
			label: "Threat Roll",
			uuids: [
				// "RollTable.IKbSTF90UMkAz9P1",
				// "RollTable.5GneIVte3cmO2xu7",
			],
		},
		{
			label: "Light Roll 1",
			uuids: [
				// "RollTable.WxAXBspXMfk7FmrD",
				// "RollTable.LW5bCxtyQAlar3l8",
			],
		},
		{
			label: "Light Roll 2",
			uuids: [
				// "RollTable.WxAXBspXMfk7FmrD",
				// "RollTable.LW5bCxtyQAlar3l8",
			],
		},
		{
			label: "Light Roll 3",
			uuids: [
				// "RollTable.WxAXBspXMfk7FmrD",
				// "RollTable.LW5bCxtyQAlar3l8",
			],
		},
	],
};

async function findMacro(name) {
	const matches = game.macros.contents
		.filter(macro => macro.name === name)
		.map(macro => ({macro}));

	if (!matches.length) {
		for (const pack of game.packs) {
			if (pack.documentName !== "Macro") continue;

			const index = await pack.getIndex({fields: ["name"]});
			for (const entry of index) {
				if (entry.name === name) matches.push({pack, entry});
			}
		}
	}

	if (matches.length > 1) {
		const locations = matches.map(({pack}) => pack?.collection ?? "world Macros").join(", ");
		ui.notifications.error(`Found multiple Macros named "${name}" in ${locations}. Keep the name unique.`);
		return null;
	}
	if (!matches.length) {
		ui.notifications.error(`No Macro named "${name}" was found in world Macros or Macro compendiums.`);
		return null;
	}

	const {macro: worldMacro, pack, entry} = matches[0];
	const macro = worldMacro ?? await pack.getDocument(entry._id);
	if (!macro || macro.type !== "script") {
		const location = pack?.collection ?? "world Macros";
		ui.notifications.error(`The Macro "${name}" in "${location}" is missing or is not a Script Macro.`);
		return null;
	}

	return macro;
}

if (!game.user.isGM) {
	ui.notifications.error("Only a GM can advance world time.");
	return;
}

const advanceRound = await findMacro("Advance Round");
if (!advanceRound) return;

await advanceRound.execute({advanceRoundConfig: ADVANCE_ROUND_CONFIG});
