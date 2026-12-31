# Good Morning Beta

An agent that lives on a Fly.io Sprite and uses two Sprites connectors, a calendar and Telegram. Its morning automation ran by itself at 6:30 AM India time on 28, 29, 30 and 31 December 2026.

Good Morning Beta turns a calendar plan into a glittery morning card in Hindi and English. It is a way to tell family what your day holds, in the style of the rose and rainbow cards they already send. Beta means child in Hindi.

**[Make a card in your browser](https://black1plague2.github.io/good-morning-beta/)**

<img src="docs/example.svg" width="360" alt="Made up Good Morning card with roses and an exam at 11 AM">

## How a morning goes

At 6:30 AM India time, a Fly.io automation wakes a Sprite, a small computer that can sleep between jobs. The Sprite reads the day through a calendar connector. The helper sends Garv a draft and a private note on Telegram explaining what it chose, what it kept back and what needed a question.

Garv can approve, change the plan or style, pick a quiet card, skip today or pause. Approving also publishes the card on the private parent pages. Garv forwards it into the family chat when it feels right.

A parent can tap Eat something, Proud of you or Call me. The tap goes to Garv. If Garv chooses I ate, that answer can go into tomorrow’s draft for review. The buttons still work on a day with no card.

```mermaid
flowchart LR
  A["Morning automation wakes the Sprite"] --> B["Calendar connector supplies plans"]
  B --> C["Helper drafts a card"]
  C --> D["Garv reviews it on Telegram"]
  D -->|Garv approves| E["Parents can see the card"]
  E -->|Parent taps a reply| D
```

## Who decides what

The helper sorts plans, may ask for wording in Hindi and English, and chooses a style. It remembers rules Garv teaches it, such as keeping gym plans private. It can suggest a quiet card when the day calls for care. If it cannot get model wording in time, it uses the plan wording it already knows or offers a greeting.

Garv decides what the family sees. Allowing a kind of plan in the future still leaves each card for Garv to approve. Calendar plans can describe what is scheduled. Garv supplies any claims about what really happened, such as eating a meal.

## What stays private

The calendar and Telegram keys stay in their Fly.io connectors, off the Sprite’s disk. The ChatGPT sign in used by the model is stored on the Sprite. The app can send an eligible calendar title and its time to the model for wording. It leaves out calendar guests, notes and locations. It saves checked wording for review, approved cards, rules and replies. The raw calendar title is kept out of app state.

Each parent gets a private link for today’s approved card and buttons. The public page uses made up plans, cards and receipts. It draws and saves cards in your browser without contacting the Sprite.

Garv can send `/forget` to clear saved family data and revoke the parent links. The app keeps the date needed to prevent another scheduled send and the Telegram update ID needed to avoid handling the same request twice. Copies already sent to chat and any service logs or backups have their own retention.

## Try it yourself

* Open the [card maker](https://black1plague2.github.io/good-morning-beta/) and choose a made up plan. It works in your browser with no sign in.
* With Node 26 available, run `npm run samples` in this folder and open `out/contact-sheet.html`, which that command makes. The app uses zero npm dependencies.
* Run `npm start` to start the local service with a made up calendar and a pretend messenger. The [Sprite setup](deploy/README.md) covers real connectors and the morning automation.
* Run `npm test` to run the local checks in one Node process. See the [results](docs/RESULTS.md) and the [checks for a live run](docs/TO_CHECK.md).

Idea and plan written 23 to 25 Dec. All code and pictures made from 27 Dec.
