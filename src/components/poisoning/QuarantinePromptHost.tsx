/**
 * Opens the quarantine prompt for a page whose rows are drawn by a plain script (the Transactions
 * page): it waits for askQuarantine(address) and answers with emitMoved(address)
 * (./quarantineEvents.ts). Draws nothing until asked.
 */

import React, { useEffect, useState } from 'react';
import { QuarantinePrompt } from './QuarantinePrompt';
import { emitMoved, onAskQuarantine } from './quarantineEvents';

export function QuarantinePromptHost() {
	const [address, setAddress] = useState<string | null>(null);
	useEffect(() => onAskQuarantine(setAddress), []);
	if (!address) return null;
	return (
		<QuarantinePrompt
			key={address}
			target={{ address }}
			onClose={() => setAddress(null)}
			onMoved={(moved) => { setAddress(null); emitMoved(moved); }}
		/>
	);
}

export default QuarantinePromptHost;
