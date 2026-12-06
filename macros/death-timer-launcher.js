if (!game.user.isGM) {
	ui.notifications.error("Only a GM can open the Death Timer.");
	return;
}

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

const tracker = await findMacro("Death Timer Tracker");
if (!tracker) return;

await tracker.execute();
