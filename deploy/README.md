# Run on a Fly.io Sprite

## Service and secrets

1. Copy the project onto a Sprite with Node 26. The app uses zero npm dependencies. Use one server process and set `STATE_FILE` to a writable file in a persistent private folder. Keep that folder when replacing the app files.
2. Set `PORT` and a `HOST` that reaches the Sprite’s web service. Set `PARENT_BASE` to the HTTPS origin of that service. Supply `OWNER_CHAT_ID` for the owner’s private Telegram chat and use separate random values for `TELEGRAM_WEBHOOK_SECRET` and `SCHEDULE_SECRET`. Keep these settings in the private service environment.
3. Give the Sprite access to the calendar connector. Set `CALENDAR_SOURCE=ical` and `ICAL_CONNECTOR_BASE` to the connector base. The app requests `/basic.ics`. An existing full connector URL can go in `ICAL_CONNECTOR_URL`. The Google adapter uses `CALENDAR_SOURCE=google` and `GOOGLE_CONNECTOR_BASE`.
4. Set `TELEGRAM_CONNECTOR_BASE` to the bot connector base. Grant `sendPhoto`, `sendDocument`, `sendMessage` and `answerCallbackQuery`. The PNG renderer uses the librsvg command and Hindi fonts on the Sprite. When PNG conversion fails, the owner gets an SVG document with the same buttons and a notice.
5. Keep the private calendar feed key and Telegram bot token in their connectors. Confirm the Sprite network policy allows the required connector and model traffic. Check the spending limit in Fly.io.

## Morning and replies

1. Start the service with `npm start`. Register the Telegram webhook at `/hooks/telegram` on the service with the matching secret and the `message` and `callback_query` update types. Verify the owner can use `/today`.
2. Schedule `npm run morning` at 6:30 AM in `Asia/Kolkata`. Use the project directory and the same `PORT` and `SCHEDULE_SECRET` as the service. The automation calls the service on the Sprite itself.
3. For a rules only run, set `MODEL=off`. To let a model pick the words, sign in to ChatGPT through Codex on the Sprite, set `MODEL=codex` and restart the service. The ChatGPT sign in lives on the Sprite’s disk. `MODEL_NAME` can select a model. The app keeps the rule based draft available if the model times out or fails.
4. Approve a test card. Use `/parent` with a separate slot number for each parent and share each private link individually. Reusing a slot replaces its link. `/today` can retrieve a draft or approved card if a Telegram send is missed.
5. For the public page, publish the repository root as plain files on GitHub Pages using the included Pages marker. Link to the `public/` directory. Keep `src/` next to it because the maker imports the shared card renderer. The page uses only made up material.

See the [live checklist](../docs/TO_CHECK.md) before sharing real cards.
