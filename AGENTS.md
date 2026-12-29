# Renegade HQ release checks

Use plain ASCII quotation marks in userscripts. Run `node test-pda-source.cjs <candidate>` on the exact userscript before publishing to any feed, including direct owner hotfixes and automated releases. Stop publication if the check fails. Verify that the published blob matches the tested file.
