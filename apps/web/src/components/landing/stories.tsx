"use client";

import { CameraScreen, ChatScreen, HomeScreen, LockScreen, type ChatLine } from "./cards";
import type { Feature, Mark, PlayEvent, Screen, Slot, Spot, Story, Target } from "./story-player";

// The stories, one module each, told on the module's real screens. Every
// link between modules named here exists in the app (packages/core
// module-features.ts is the registry). The household is an example, written
// like a real one, not anyone's data. The copy states what the feature does.

const m = (scene: Mark["scene"], mark: string): Mark => ({ scene, mark });
/** A spot on a phone: a measured control, or a measured line of text widened to its row. */
const at = (on: Slot, rect: Target, row = false): Spot => ({ on, rect, row });
/** A feature that points at a spot the whole time, lit in its turn. */
const point = (name: string, text: string, target: Spot): Feature => ({ name, text, target });
/** A feature that plays a short timeline. */
const play = (name: string, text: string, events: readonly PlayEvent[]): Feature => ({ name, text, play: events });
/** A feature that only states a fact. */
const fact = (name: string, text: string): Feature => ({ name, text });

const HOME_SCREEN: Screen = { node: <HomeScreen />, label: "The Android home screen with the Skylight widget: 2 of 2 left today, the weather, and Upcoming by day" };

export const HOME_STORY: Story = {
  id: "home",
  room: "home",
  name: "Home",
  label: "The Home screen: the day's count, the weather, the next item, and the Upcoming feed that every tile fills",
  steps: [
    {
      title: "The day on one screen",
      features: [
        point("Today count.", "Tasks left today, for you and for the household, with a meter.", at("a", m("home", "count"))),
        point("Weather.", "Current conditions from Open-Meteo, the hour the rain starts, and a tip.", at("a", m("home", "weather"))),
        point("Now card.", "The next item due, with its time, its tile, and a slide to complete it.", at("a", m("home", "now"))),
        point("Upcoming.", "Every tile's dated items in one feed, grouped by day.", at("a", m("home", "upcoming"))),
      ],
      a: "home",
    },
    {
      title: "One feed for every tile",
      features: [
        point("Calendar.", "Dentist, 2:30 PM. An event from the household calendar.", at("a", m("home-upcoming", "dentist"))),
        point("Tasks.", "Book the plumber. A task with a due day and a priority.", at("a", m("home-upcoming", "plumber"))),
        point("Documents.", "Renew dishwasher warranty. A reminder from a document's expiry date.", at("a", m("home-upcoming", "warranty"))),
        point("Checklists.", "Hosting Saturday. A dated checklist with its progress, 3 of 9.", at("a", m("home-upcoming", "hosting"))),
      ],
      a: "home-upcoming",
    },
  ],
};

export const CAPTURE_STORY: Story = {
  id: "capture",
  room: "home",
  name: "Capture",
  label: "Capture: one + opens a sheet for every tile; type first, see what already matches, then add it where it belongs or ask Rooftap",
  steps: [
    {
      title: "One + for everything",
      features: [
        play("The roof button.", "Tap the + on any screen. Hold it to go straight to a chat with Rooftap.", [
          { at: 0, show: { a: "home" } },
          { at: 200, highlight: at("a", m("home", "roof")) },
          { at: 900, tap: m("home", "roof") },
          { at: 1300, show: { a: "capture" } },
          { at: 1600, highlight: at("a", m("capture", "field")) },
          { at: 3300, highlight: null },
        ]),
        point("Every tile.", "A cost, a scanned document, a grocery, a to-do, an event, a recipe or a checklist, each one tap away.", at("a", m("capture", "grocery"), true)),
        fact("Only your tiles.", "A tile the household has switched off does not show here."),
        point("Chat with Rooftap.", "Questions and multi-step asks go to the Assistant.", at("a", m("capture", "chat"), true)),
      ],
      a: "capture",
    },
    {
      title: "Type first, decide after",
      features: [
        point("It searches as you type.", "What you type matches across every tile, shown as each one's own rows.", at("a", m("capture-search", "costRow"), true)),
        point("Already there.", "The insurance renewal is a cost and a reminder task, so nothing gets added twice.", at("a", m("capture-search", "taskRow"), true)),
        play("Add it as.", "Make it a to-do, a grocery or a cost. The form opens with the text filled in.", [
          { at: 0, show: { a: "capture-search" } },
          { at: 200, highlight: at("a", m("capture-search", "todo"), true) },
          { at: 1200, tap: m("capture-search", "todo") },
          { at: 1700, show: { b: "capture-todo" } },
          { at: 1700, pop: "b" },
          { at: 2000, highlight: at("b", m("capture-todo", "task"), true) },
          { at: 3800, highlight: null },
        ]),
        point("Or ask.", "Ask Rooftap sends the same text to the Assistant, which can answer or make the change.", at("a", m("capture-search", "ask"), true)),
      ],
      a: "capture-search",
      b: "capture-todo",
    },
  ],
};

export const GROCERIES_STORY: Story = {
  id: "groceries",
  room: "groceries",
  name: "Groceries",
  label: "Groceries: aisles or one list, a swipe to get an item, shelf life, the rewards card, and the trip that lands in Costs",
  steps: [
    {
      title: "Your aisles, in your store's order",
      features: [
        play("Aisle sort.", "Items group by aisle, in the order you set for your store. Or switch to one list of every item.", [
          { at: 300, tap: m("groceries-aisles", "oneList") },
          { at: 700, show: { a: "groceries-flat" } },
          { at: 2600, tap: m("groceries-flat", "aisles") },
          { at: 3000, show: { a: "groceries-aisles" } },
        ]),
        play("Swipe right: got.", "The item moves to the trolley. Swipe left: have, it is in the house. Undo on both.", [
          { at: 300, swipe: m("groceries-aisles", "lemons"), dx: 190 },
          { at: 650, show: { a: "groceries-swipe" } },
          { at: 1200, show: { a: "groceries-got" } },
        ]),
        play("Track the shop.", "After the first got, the list offers to log the trip as one cost.", [
          { at: 200, highlight: at("a", m("groceries-got", "track")) },
          { at: 2400, highlight: null },
        ]),
        fact("Only needed.", "Hides the items marked have. Quantity, unit and note per item."),
      ],
      a: "groceries-aisles",
    },
    {
      title: "Restock before it runs out",
      features: [
        play("Shelf life.", "Each item learns how long it lasts in your house from its buy and got dates. The meter shows the days left.", [
          { at: 200, highlight: at("a", m("groceries-aisles", "onions"), true) },
          { at: 2400, highlight: null },
        ]),
        play("Might be running low.", "Items past their shelf life are offered back as chips. Add all puts them on the list in one tap.", [
          { at: 200, highlight: at("a", m("groceries-aisles", "reAdd")) },
          { at: 1600, tap: m("groceries-aisles", "addAll") },
          { at: 2600, highlight: null },
        ]),
        fact("Price memory.", "The last price and the lowest price per item, from what was logged."),
        fact("Essentials.", "Items the house never runs out of are flagged and come back by themselves."),
      ],
      a: "groceries-aisles",
    },
    {
      title: "From the list to the till",
      features: [
        fact("Running total.", "The items in the trolley and their sum, while you shop."),
        play("Rewards cards.", "Any barcode or QR code, for the household or just you. One tap at the checkout.", [
          { at: 300, tap: m("groceries-shopping", "rewards") },
          { at: 700, show: { a: "groceries-rewards" } },
        ]),
        fact("Receipt scan.", "Photograph the receipt. The total and the store are read from it."),
      ],
      a: "groceries-shopping",
    },
    {
      title: "The trip lands in Costs",
      features: [
        play("Finish the shop.", "Done confirms the total and the receipt. The trip goes to Costs as one line with its total and date.", [
          { at: 300, tap: m("groceries-shopping", "done") },
          { at: 900, show: { b: "costs-groceries" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("costs-groceries", "trip"), true) },
          { at: 3400, highlight: null },
        ]),
        fact("Grocery budget.", "The Groceries category shows each trip against the grocery estimate."),
        fact("Receipt filed.", "The receipt photo is stored in Documents, linked to the cost."),
      ],
      a: "groceries-shopping",
      b: "costs-groceries-before",
    },
  ],
};

export const CALENDAR_STORY: Story = {
  id: "calendar",
  room: "calendar",
  name: "Calendar",
  label: "Calendar: dated tasks and checklists in the agenda, an event from a link, and the push that says when to leave",
  steps: [
    {
      title: "Every date in one agenda",
      features: [
        play("Dated tasks and checklists.", "A task or a checklist with a date is on the calendar. No second entry.", [
          { at: 200, highlight: at("a", m("calendar", "hosting")) },
          { at: 1500, highlight: at("a", m("calendar", "sensor")) },
          { at: 2800, highlight: null },
        ]),
        play("Day and agenda views.", "One calendar for the household, as a day grid or a list.", [
          { at: 200, highlight: at("a", m("calendar", "agenda")) },
          { at: 1800, highlight: null },
        ]),
        fact("Google Calendar.", "Two-way sync. Each person picks which events go to their Google account."),
        fact("Shared or private.", "Set per event."),
      ],
      a: "calendar",
    },
    {
      title: "Paste a link, get an event",
      features: [
        play("Fill from a link.", "Paste an event page, a ticket photo or an .ics file. Title, time, place and price are read into the form.", [
          { at: 300, tap: m("calendar-event", "fill") },
        ]),
        play("Save.", "The event lands on the shared calendar.", [
          { at: 300, tap: m("calendar-event", "save") },
          { at: 800, show: { b: "calendar" } },
          { at: 800, pop: "b" },
          { at: 1100, highlight: at("b", m("calendar", "jazz"), true) },
          { at: 3200, highlight: null },
        ]),
        fact("Ticket cost.", "The price becomes a Going out line in Costs."),
        fact("Travel time.", "Computed from your address to the venue and stored on the event."),
      ],
      a: "calendar-event",
      b: "calendar-no-jazz",
    },
    {
      title: "Leave on time",
      features: [
        play("Leave-by push.", "Sent one hour before the computed leave time, from the travel time to the venue.", [{ at: 400, pop: "b" }]),
        fact("Day-before reminder.", "Includes the forecast for the event."),
        fact("On Home too.", "The event waits in Upcoming with the same time."),
        fact("For the household.", "Everyone the event is shared with gets the push."),
      ],
      a: "calendar-event",
      b: { node: <LockScreen time="18:00" title="Leave by 6:30 pm for Jazz at the Lighthouse" body="20 min by car to Lighthouse Bar, starts 7:00pm" />, label: "A lock screen with a push from Rooftap: leave by 6:30 pm for Jazz at the Lighthouse, 20 minutes by car to Lighthouse Bar, starts at 7" },
    },
  ],
};

const COOKBOOK: Screen = {
  node: <CameraScreen title="Lasagne" lines={["Serves 6 · 20 min prep · 60 min cook", "500 g beef mince, 1 onion, 700 g passata,", "250 g ricotta, 12 lasagne sheets, parmesan, 2 eggs", "Brown the mince with the onion, then add the passata"]} />,
  label: "The camera pointed at a cookbook page for lasagne",
};

export const RECIPES_STORY: Story = {
  id: "recipes",
  room: "recipes",
  name: "Recipes",
  label: "Recipes: a cookbook page scanned into a recipe, its missing ingredients added to Groceries, a week of dinners, and cook mode with timers",
  steps: [
    {
      title: "Scan a page, keep the recipe",
      features: [
        play("Can make now.", "A filter for the recipes whose ingredients are all in the house.", [
          { at: 200, highlight: at("b", m("recipes", "canMake")) },
          { at: 1800, highlight: null },
        ]),
        play("Scan a page.", "Point the camera at a cookbook page. Ingredients, servings and times are read into a recipe.", [
          { at: 300, tap: [156, 700, 78, 78] },
          { at: 900, show: { b: "recipe-lasagne" } },
          { at: 900, pop: "b" },
        ]),
        play("Have or need.", "Each ingredient is checked against Groceries. 5 of 7 in the house.", [
          { at: 200, highlight: at("b", m("recipe-lasagne", "have"), true) },
          { at: 2200, highlight: null },
        ]),
        fact("Cuisines and methods.", "Tags for baking, cooking, roasting, Italian, Thai, or your own."),
      ],
      a: COOKBOOK,
      b: "recipes",
    },
    {
      title: "Missing ingredients go on the list",
      features: [
        play("Add missing.", "One tap puts the 2 missing ingredients on the grocery list.", [
          { at: 300, tap: m("recipe-lasagne", "addMissing") },
          { at: 800, show: { b: "groceries-recipe" } },
          { at: 800, pop: "b" },
        ]),
        play("In their aisles.", "Ricotta under dairy, sheets under pantry, with the quantity the recipe needs.", [
          { at: 200, highlight: at("b", m("groceries-recipe", "sheets"), true) },
          { at: 1400, highlight: at("b", m("groceries-recipe", "ricotta"), true) },
          { at: 2800, highlight: null },
        ]),
        fact("Recipe chip.", "Each item names the recipe that wants it."),
        fact("After the shop.", "Buy them, and the recipe shows 7 of 7."),
      ],
      a: "recipe-lasagne",
      b: "groceries-no-recipe",
    },
    {
      title: "Plan the week",
      features: [
        play("Seven nights.", "Each night has a recipe and a cook, and shows what is in stock.", [
          { at: 200, highlight: at("a", m("recipes-week", "curry"), true) },
          { at: 2200, highlight: null },
        ]),
        point("Draft my week.", "The Assistant plans the empty nights from your recipes and the food in the house.", at("a", m("recipes-week", "draft"))),
        play("Several dishes.", "A main, a side and a dessert on one night.", [
          { at: 200, highlight: at("a", m("recipes-week", "sat"), true) },
          { at: 2200, highlight: null },
        ]),
        play("Busy evenings.", "A dinner out on the calendar shows as a hint on its night.", [
          { at: 200, highlight: at("a", m("recipes-week", "hint")) },
          { at: 2200, highlight: null },
        ]),
        fact("Missing ingredients.", "The week's missing ingredients go to Groceries in one tap."),
        fact("Tonight on Home.", "Home shows the dinner for tonight."),
      ],
      a: "recipes-week",
    },
    {
      title: "Cook mode",
      features: [
        point("One step at a time.", "The step shows in large text and the screen stays on. Swipe to go to the next step.", at("a", m("cook-lasagne", "step"))),
        point("Timers from the steps.", "A step that says 40 minutes gets a 40 minute timer. On Android the timer shows in the notification bar.", at("a", m("cook-lasagne", "timer"))),
        point("Steps with times.", "Each step shows its times before you start.", at("b", m("recipe-lasagne-steps", "bake"))),
        fact("Several at once.", "Cook more than one recipe. Each keeps its own step and timers, in a small head over every screen."),
        fact("Ask while you cook.", "Ask the Assistant about the step you are on."),
      ],
      a: "cook-lasagne",
      b: "recipe-lasagne-steps",
    },
  ],
};

const chat1: ChatLine[] = [{ from: "you", text: "What can I cook with what we have?" }];
const chat1b: ChatLine[] = [
  ...chat1,
  { from: "assistant", tools: ["homeup · get_grocery_items"], text: "You bought scotch fillet and potatoes yesterday, so steak and potatoes tonight. For the lasagne that you like, you only need lasagne sheets and ricotta." },
];
const chat2: ChatLine[] = [{ from: "you", text: "How is the house?" }];
const chat2b: ChatLine[] = [...chat2, { from: "assistant", tools: ["home-assistant · get_states"], text: "All quiet. The hallway motion sensor battery is at 9 percent. Shall I add batteries to the groceries and a to-do to change them?" }];
const chat2c: ChatLine[] = [...chat2b, { from: "you", text: "Yes" }];
const chat2d: ChatLine[] = [...chat2c, { from: "assistant", tools: ["homeup · create_grocery_item", "homeup · create_task"], text: "Done. AA batteries are on the list, and the task is due on Saturday." }];

const chat = (lines: ChatLine[], label: string, typing = false): Screen => ({ node: <ChatScreen lines={lines} typing={typing} />, label });

export const MCP_STORY: Story = {
  id: "mcp",
  room: "household",
  name: "MCP",
  label: "AI assistants over MCP: a chat that reads the groceries, and a sensor battery that becomes a grocery item and a to-do",
  steps: [
    {
      title: "Use your own AI",
      features: [
        play("Reads your data.", "Rooftap exposes its tiles as MCP tools. The assistant called get_grocery_items and answered from the real list and the recipes.", [
          { at: 300, show: { a: chat(chat1, "The assistant is typing", true) } },
          { at: 1700, show: { a: chat(chat1b, "The assistant answers: steak and potatoes tonight, and the lasagne needs only sheets and ricotta") } },
          { at: 2000, highlight: at("b", m("recipes", "lasagne"), true) },
          { at: 4200, highlight: null },
        ]),
        play("Writes back.", "Connect Home Assistant's own MCP server to the same assistant. A low sensor battery becomes a grocery item.", [
          { at: 0, show: { a: chat(chat2, "A chat with an assistant: How is the house?"), b: "groceries-plain" } },
          { at: 600, show: { a: chat(chat2, "The assistant is typing", true) } },
          { at: 1600, show: { a: chat(chat2b, "The assistant: the hallway motion sensor battery is at 9 percent, shall I add batteries and a to-do?") } },
          { at: 2800, show: { a: chat(chat2c, "You answer yes") } },
          { at: 3300, show: { a: chat(chat2c, "The assistant is typing", true) } },
          { at: 4200, show: { a: chat(chat2d, "The assistant: done, AA batteries are on the list and the task is due on Saturday") } },
          { at: 4400, show: { b: "groceries-batteries" } },
          { at: 4400, pop: "b" },
          { at: 4700, highlight: at("b", m("groceries-batteries", "batteries"), true) },
          { at: 6800, highlight: null },
        ]),
        play("Every tile.", "The to-do lands in Tasks, due Saturday. Groceries, tasks, calendar events and costs each have tools to read and write.", [
          { at: 300, show: { b: "tasks-week" } },
          { at: 300, pop: "b" },
          { at: 600, highlight: at("b", m("tasks-week", "sensor"), true) },
          { at: 3000, highlight: null },
        ]),
        fact("Scoped keys.", "Per key: read-only mode, a tool picker, an expiry. Each row records that the assistant created it."),
      ],
      a: chat(chat1, "A chat with an assistant: What can I cook with what we have?"),
      b: "recipes",
    },
  ],
};

export const SHOPPER_STORY: Story = {
  id: "shopper",
  room: "shopper",
  name: "Shopper",
  label: "Shopper: a watchlist with a deal rating per item, a price history, every store's price, a plan to buy that lands in Tasks and Costs, and Scout picks for a brief",
  steps: [
    {
      title: "Buy when the price drops",
      features: [
        point("Good now.", "The count of watched items at a good price today, and how many hit your target.", at("a", m("shopper", "good"))),
        play("Deal rating.", "Great at the 90-day low or 15% under the usual price. Good at 5 to 15% under. Fair within 5%. Above usual over that.", [
          { at: 200, highlight: at("a", m("shopper", "airfryer")) },
          { at: 1600, highlight: at("a", m("shopper", "desk")) },
          { at: 3000, highlight: null },
        ]),
        play("Target price.", "Set the price you want to pay. The row says Hit target when a store reaches it.", [
          { at: 200, highlight: at("a", m("shopper", "vacuum")) },
          { at: 1400, tap: m("shopper", "vacuum") },
          { at: 1900, show: { b: "shopper-item" } },
          { at: 1900, pop: "b" },
          { at: 2200, highlight: at("b", m("shopper-item", "verdict")) },
          { at: 4200, highlight: null },
        ]),
        fact("Ideas and bought.", "Keep ideas without a price check. Bought items keep their last price."),
      ],
      a: "shopper",
      b: "shopper-item",
    },
    {
      title: "Price history on your server",
      features: [
        point("Cheapest now.", "The lowest price found, and the store distance when the store is near you.", at("a", m("shopper-item", "hero"))),
        point("Price history.", "One daily low per item, over 30 days, 90 days or a year. The usual range is marked.", at("a", m("shopper-item", "history"))),
        point("Every store.", "Each store's price, cheapest first, with its distance and stock.", at("a", m("shopper-item", "jb"))),
        fact("Daily check.", "A cron job calls the refresh route once a day. It checks each watched item again."),
      ],
      a: "shopper-item",
    },
    {
      title: "Pluggable price sources",
      features: [
        point("Sources by region.", "An AU server ships with Google Shopping via SerpApi, store locations from OpenStreetMap and deals from OzBargain.", at("a", m("shopper-item-buy", "sources"))),
        point("Your own price.", "Add a price you saw in a store. It sits with the others.", at("a", m("shopper-item-buy", "manual"))),
        point("Shared deals.", "Posts from deal sites that match the item.", at("a", m("shopper-item-buy", "deals"))),
        play("Plan to buy.", "One tap writes a to-do in Tasks and a planned cost in Costs, at the cheapest store.", [
          { at: 300, tap: m("shopper-item-buy", "plan") },
          { at: 900, show: { b: "tasks-shopper" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("tasks-shopper", "buy"), true) },
          { at: 3400, highlight: null },
        ]),
        fact("Add a source.", "A source is a manifest and one server file, or a web service you run. The contributor guide is in the repo."),
      ],
      a: "shopper-item-buy",
      b: "tasks",
    },
    {
      title: "Scout: picks for a brief",
      features: [
        play("A brief.", "Write what you need, a budget and where to look. Scout checks the stores and returns up to three picks.", [
          { at: 200, highlight: at("a", m("shopper-scout-list", "run")) },
          { at: 1200, tap: m("shopper-scout-list", "run") },
          { at: 1700, show: { a: "shopper-scout" } },
          { at: 2000, highlight: at("a", m("shopper-scout", "hero")) },
          { at: 3600, highlight: null },
        ]),
        point("A role per pick.", "Best value, best picture, or a stretch. A pick over the budget shows only with a reason.", at("a", m("shopper-scout", "best"))),
        play("Why it fits.", "Each pick says why it fits the brief, and lists the pages it read.", [
          { at: 200, pop: "b" },
          { at: 400, highlight: at("b", m("shopper-scout-pick", "why"), true) },
          { at: 2600, highlight: null },
        ]),
        play("Watch the price.", "One tap puts the pick on the watchlist, with a daily price check.", [
          { at: 0, show: { b: "shopper-scout-pick" } },
          { at: 300, tap: m("shopper-scout-pick", "watch") },
          { at: 900, show: { b: "shopper-scout-list" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("shopper-scout-list", "tv")) },
          { at: 3400, highlight: null },
        ]),
        play("Ask, or change the search.", "Ask about the picks and Scout answers from what it found. Raise the budget or add a must-have, and it searches again with the new picks below.", [
          { at: 0, show: { a: "shopper-scout-thread" } },
          { at: 300, highlight: at("a", m("shopper-scout-thread", "answer")) },
          { at: 2400, highlight: at("a", m("shopper-scout-thread", "again")) },
          { at: 3600, highlight: at("a", m("shopper-scout-thread", "grill"), true) },
          { at: 5400, highlight: null },
        ]),
        play("Or ask the Assistant.", "Ask the Assistant to find something. It starts the Scout search for you and links to the picks.", [
          { at: 0, show: { b: "assistant-scout" } },
          { at: 200, pop: "b" },
          { at: 500, highlight: at("b", m("assistant-scout", "open")) },
          { at: 2800, highlight: null },
        ]),
        fact("Your key or Plus.", "Scout runs on the household's own AI key. On the hosted service it uses the Plus allowance. Questions about the picks do not count toward it."),
      ],
      a: "shopper-scout-list",
      b: "shopper-scout-pick",
    },
  ],
};

export const REWARDS_STORY: Story = {
  id: "rewards",
  room: "rewards",
  name: "Rewards",
  label: "Rewards: loyalty cards and memberships with the stores they work at, a store lookup at the till, the card's barcode, and the perks that end soon",
  steps: [
    {
      title: "Which card works here",
      features: [
        point("Your cards.", "Loyalty cards and memberships as card faces, each with its store count. A card is shared or just yours.", at("a", m("rewards", "everyday"))),
        play("Store lookup.", "Type the store you are at. The cards that work there come first, best perk first.", [
          { at: 200, highlight: at("a", m("rewards", "search")) },
          { at: 1200, show: { a: "rewards-store" } },
          { at: 1500, highlight: at("a", m("rewards-store", "match")) },
          { at: 3300, highlight: null },
        ]),
        play("At the till.", "One tap shows the card's barcode, with the screen kept awake.", [
          { at: 0, show: { a: "rewards-store" } },
          { at: 300, tap: m("rewards-store", "show") },
          { at: 900, show: { b: "rewards-card" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("rewards-card", "perk"), true) },
          { at: 3200, highlight: null },
        ]),
        point("Expiry.", "A membership shows when it expires.", at("a", m("rewards", "costco"))),
      ],
      a: "rewards",
      b: "rewards-card",
    },
    {
      title: "Stores and perks per scheme",
      features: [
        point("Many stores per scheme.", "One scheme lists every partner store. Common AU schemes start with their stores. Paste a list from the scheme's website to add more.", at("b", m("rewards-card", "stores"), true)),
        point("Ending soon.", "Perks with an end date in the next 30 days come first.", at("a", m("rewards-perks", "print"), true)),
        point("Every perk.", "A percent, an amount, points or a freebie, for one store or for all of them.", at("a", m("rewards-perks", "bws"), true)),
        fact("In Groceries too.", "The rewards card button in Groceries opens the same cards at the checkout."),
      ],
      a: "rewards-perks",
      b: "rewards-card",
    },
  ],
};

const tg = (lines: ChatLine[], label: string, typing = false): Screen => ({
  node: <ChatScreen lines={lines} typing={typing} name="Wattle St" status="bot" />,
  label,
});
const tg1: ChatLine[] = [{ from: "you", text: "We need dishwasher tablets, and the recycling is full" }];
const tg1b: ChatLine[] = [
  ...tg1,
  { from: "assistant", text: "Two changes wait for your OK:\n• Add \"Dishwasher tablets\" to Groceries\n• Add \"Take out the recycling\" to Tasks", buttons: ["Do all 2", "Not now"] },
];
const tg1c: ChatLine[] = [...tg1b, { from: "assistant", text: "Done. Dishwasher tablets are on the list, and the task is due tonight." }];

export const ASSISTANT_STORY: Story = {
  id: "assistant",
  room: "assistant",
  name: "Assistant",
  label: "The Assistant: quick asks, named chats and a household thread, changes that wait for an OK, Home Assistant, trust and spending per household, and Telegram",
  steps: [
    {
      title: "Ask it in the app",
      features: [
        point("Quick asks.", "Ask from the top of the Assistant tile. A quick ask takes follow-ups for 30 minutes, then closes.", at("a", m("assistant", "ask"))),
        play("Named chats.", "Keep a conversation under a name. Pin it to keep it on top. This one added the lasagne's missing ingredients, wine on a checklist and a task for Noa.", [
          { at: 200, highlight: at("a", m("assistant", "chats")) },
          { at: 1200, tap: m("assistant", "chats") },
          { at: 1700, show: { b: "assistant-hosting" } },
          { at: 1700, pop: "b" },
          { at: 2000, highlight: at("b", m("assistant-hosting", "recipe")) },
          { at: 3600, highlight: null },
        ]),
        play("Household thread.", "One thread for the whole house. Each message shows who wrote it.", [
          { at: 200, highlight: at("a", m("assistant", "household")) },
          { at: 1200, tap: m("assistant", "household") },
          { at: 1700, show: { b: "assistant-household" } },
          { at: 1700, pop: "b" },
        ]),
        point("Waiting on your OK.", "The count of changes that wait for a tap.", at("a", m("assistant", "pending"))),
      ],
      a: "assistant",
      b: "assistant-household",
    },
    {
      title: "Changes wait for your OK",
      features: [
        point("Proposals.", "Under Ask first, each change is one line on a card, with the tile it goes to.", at("a", m("assistant-household", "proposal"))),
        play("Do all 2.", "One tap makes both changes. Not now drops them.", [{ at: 300, tap: m("assistant-household", "doAll") }]),
        fact("What it reaches.", "Tasks, the calendar, the budget, groceries, recipes, checklists, Home Setup and Shopper, with the same tools as the MCP server."),
        fact("Memory.", "It keeps short facts about the household. Anyone in the home can read and remove them."),
      ],
      a: "assistant-household",
    },
    {
      title: "Searches and finds",
      features: [
        point("Near me.", "Ask for places near you. The phone sends where you are, and the answer gives each place's distance and hours.", at("a", m("assistant-near-me", "places"))),
        point("Where it looked.", "The answer says where the search started.", at("a", m("assistant-near-me", "from"))),
        fact("Web search.", "It searches the web when the answer is not in the house. The server operator can turn web search off."),
        fact("Photos.", "Send a photo with a message. The Assistant can file a copy in Documents."),
        point("Then it acts.", "The filter goes on the grocery list, under the same trust level as any change.", at("a", m("assistant-near-me", "added"))),
      ],
      a: "assistant-near-me",
    },
    {
      title: "Home Assistant, built in",
      features: [
        play("Connect it.", "Add the Model Context Protocol Server integration in Home Assistant. Paste its URL and a long-lived token in Settings. The server stores the token encrypted.", [
          { at: 200, pop: "b" },
          { at: 400, highlight: at("b", m("assistant-home-assistant", "connected"), true) },
          { at: 2600, highlight: null },
        ]),
        point("Reads the house.", "It sees the devices you expose to Assist in Home Assistant: locks, doors, sensors and their batteries.", at("a", m("assistant-house", "garage"))),
        point("Controls it.", "Lights, covers and climate, with Home Assistant's own tools. Each change is a line marked Home Assistant.", at("a", m("assistant-house", "porch"))),
        point("One trust level.", "Read, Ask first or Act for all of Home Assistant, and a switch per tool.", at("b", m("assistant-home-assistant", "trust"))),
        fact("On your network.", "A self-hosted server reaches Home Assistant on your LAN. The hosted service needs a public https address."),
      ],
      a: "assistant-house",
      b: "assistant-home-assistant",
    },
    {
      title: "Trust, models and spending",
      features: [
        point("Trust per tile.", "Read only looks things up. Ask first proposes each change. Act makes the change. A delete always asks.", at("a", m("assistant-settings", "trust"), true)),
        point("Any model.", "Gemini, OpenAI, Anthropic, OpenRouter, or a local model in Ollama or LM Studio. Quick asks can use a cheaper model.", at("b", m("assistant-spending", "models"))),
        play("Spending.", "A monthly budget for the household and a limit per person. At the limit: warn, switch to the cheaper model, or stop.", [{ at: 300, pop: "b" }]),
        fact("Usage.", "Spend by person, by feature and by model. A local model counts as free."),
      ],
      a: "assistant-settings",
      b: "assistant-spending",
    },
    {
      title: "Telegram, on your own bot",
      features: [
        play("Your bot.", "Make a bot with BotFather and put its token in .env. The telegram profile polls from your server, with no open ports.", [
          { at: 300, show: { b: tg(tg1, "A Telegram chat with the household's bot: we need dishwasher tablets, and the recycling is full") } },
          { at: 300, pop: "b" },
          { at: 900, show: { b: tg(tg1, "The bot is typing", true) } },
          { at: 1900, show: { b: tg(tg1b, "The bot lists two changes that wait for an OK, with Do all 2 and Not now buttons") } },
        ]),
        play("Buttons for changes.", "A change under Ask first arrives with buttons under the reply. One tap makes it.", [
          { at: 0, show: { b: tg(tg1b, "The bot lists two changes that wait for an OK, with Do all 2 and Not now buttons") } },
          { at: 1600, show: { b: tg(tg1c, "The bot: done, dishwasher tablets are on the list and the task is due tonight") } },
        ]),
        play("One history.", "Messages from Telegram are stored on your server like any other. The app shows them, marked Telegram.", [
          { at: 200, highlight: at("a", m("assistant-telegram", "tag")) },
          { at: 1600, highlight: at("a", m("assistant-telegram", "noa"), true) },
          { at: 3200, highlight: null },
        ]),
        fact("Private or in a group.", "Each person links an account with a code. In a group the bot answers when mentioned, in the household thread."),
      ],
      a: "assistant-telegram",
      b: tg(tg1, "A Telegram chat with the household's bot: we need dishwasher tablets, and the recycling is full"),
    },
  ],
};

export const COSTS_STORY: Story = {
  id: "costs",
  room: "costs",
  name: "Costs",
  label: "Costs: the month against a goal, a bar per month, Worth a look, the categories, and lines from other tiles",
  steps: [
    {
      title: "The month against your goal",
      features: [
        point("Spent and goal.", "$2,865 of a $4,200 goal this month.", at("a", m("costs", "spent"))),
        point("On track.", "Under goal so far, and where the month ends with what is still to come.", at("a", m("costs", "status"))),
        point("The year in one chart.", "A bar per month, in the colours of the categories.", at("a", m("costs", "chart"))),
        point("Worth a look.", "A category that runs ahead of usual, and plans that end soon, so you can look for a better deal.", at("a", m("costs", "worth"), true)),
        fact("Paid and to come.", "Each category shows what is paid and what is still to come this month."),
        fact("From other tiles.", "Grocery trips, event tickets, checklist purchases, gifts and contracts in Documents write their own cost lines."),
      ],
      a: "costs",
    },
  ],
};

export const DOCUMENTS_STORY: Story = {
  id: "documents",
  room: "documents",
  name: "Documents",
  label: "Documents: a warranty that adds a dated reminder, and a contract that is a cost and a reminder",
  steps: [
    {
      title: "Claim before the warranty ends",
      features: [
        play("Typed forms.", "Warranty, insurance, vehicle and lease, each with its own fields and dates.", [
          { at: 200, highlight: at("a", m("documents", "warranty"), true) },
          { at: 2000, highlight: null },
        ]),
        play("Expiry reminder.", "The warranty's expiry creates a task in Tasks before it runs out.", [
          { at: 300, tap: m("documents", "warranty") },
          { at: 900, show: { b: "tasks-week" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("tasks-week", "warranty"), true) },
          { at: 3400, highlight: null },
        ]),
        fact("Linked both ways.", "The task opens the document. The document shows the task."),
        fact("Folders, tags, search.", "Kitchen, house, car. Found by name or by tag."),
      ],
      a: "documents",
      b: "tasks-plain",
    },
    {
      title: "Renew on time",
      features: [
        play("Contract cost.", "The gym contract carries its monthly fee and is a recurring line in Costs.", [
          { at: 200, highlight: at("a", m("documents", "gym"), true) },
          { at: 2200, highlight: null },
        ]),
        play("Renewal task.", "Two weeks before it ends, a task asks whether to keep it.", [
          { at: 200, pop: "b" },
          { at: 300, highlight: at("b", m("tasks-gym", "gym"), true) },
          { at: 2600, highlight: null },
        ]),
        fact("Receipts arrive.", "Grocery receipts file themselves here."),
        fact("Share into it.", "A PDF or a photo from any app's share sheet goes to Documents."),
      ],
      a: "documents",
      b: "tasks-gym",
    },
  ],
};

export const CHECKLISTS_STORY: Story = {
  id: "checklists",
  room: "checklists",
  name: "Checklists",
  label: "Checklists: a dated list that becomes a to-do in Tasks, and a shopping list that logs its items in Costs",
  steps: [
    {
      title: "Plan a party, tick as you go",
      features: [
        play("Date on dashboard.", "A dated checklist is a task in Tasks that day, on the calendar and in Upcoming.", [
          { at: 300, tap: m("checklist-hosting", "date") },
          { at: 900, show: { b: "tasks-week" } },
          { at: 900, pop: "b" },
          { at: 1200, highlight: at("b", m("tasks-week", "hosting"), true) },
          { at: 3400, highlight: null },
        ]),
        fact("Progress.", "The task shows the list's progress, 3 of 9."),
        fact("Templates and repeats.", "Start from a template. A repeating list resets on its schedule."),
      ],
      a: "checklist-hosting",
      b: "tasks-plain",
    },
    {
      title: "See what the list cost",
      features: [
        play("Log checked items in Costs.", "With the switch on, each ticked item writes a cost line with its price.", [
          { at: 200, highlight: at("a", m("checklist-hosting", "logCosts"), true) },
          { at: 2200, highlight: null },
        ]),
        play("Tick.", "Wine, $26, logged under the list's category.", [{ at: 300, tap: m("checklist-hosting", "wine") }]),
        fact("Untick.", "Removes the cost line."),
        fact("Shared.", "Every tick syncs to the household."),
      ],
      a: "checklist-hosting",
    },
  ],
};

export const OCCASIONS_STORY: Story = {
  id: "occasions",
  room: "occasions",
  name: "Occasions",
  label: "Occasions: birthdays and anniversaries with a countdown, gift ideas with a budget, wishlists, and plans kept from the person they are for",
  steps: [
    {
      title: "Birthdays and gifts",
      features: [
        play("Every occasion.", "Birthdays, anniversaries and holidays, each with a date, a person and a countdown. They repeat every year.", [
          { at: 200, highlight: at("b", m("occasions-list", "mum"), true) },
          { at: 1600, highlight: at("b", m("occasions-list", "noa"), true) },
          { at: 3000, highlight: null },
        ]),
        point("Gift ideas and a budget.", "$180 of $250 for Mum. Each idea is an idea, watching, bought or booked.", at("a", m("occasions", "budget"))),
        point("Wishlists.", "Each person keeps a wishlist that the household can read. The others take an item from it as a gift idea.", at("b", m("occasions-list", "wishlist"), true)),
        fact("On the calendar.", "Birthdays show in Calendar as all-day rows."),
      ],
      a: "occasions",
      b: "occasions-list",
    },
    {
      title: "Keep it a surprise",
      features: [
        point("Kept from Noa.", "Noa does not see the plan, its gift ideas or their price watches. The database hides the rows from Noa's account.", at("a", m("occasions-noa", "kept"), true)),
        point("Watch the price.", "A gift idea can go on the Shopper watchlist, kept from the same people.", at("a", m("occasions-noa", "watching"), true)),
        fact("In the budget.", "A bought gift writes a Budget line named Gift until the day has passed."),
        fact("With the Assistant.", "Ask the Assistant to add gift ideas. In the household thread it does not mention a surprise."),
      ],
      a: "occasions-noa",
    },
  ],
};

export const HOUSE_STORY: Story = {
  id: "house",
  room: "bins",
  name: "Around the house",
  label: "Around the house: bin night on Home with whose turn it is, bin days from the council or Home Assistant, and home care jobs on a schedule",
  steps: [
    {
      title: "Bin night",
      features: [
        point("Bins out tonight.", "The night before a collection, Home shows which bins go out. Slide to finish when they are out.", at("a", m("home-bins", "bins"))),
        play("Whose turn.", "The household takes turns. Each collection shows whose turn it is.", [
          { at: 200, highlight: at("b", m("bins", "turn"), true) },
          { at: 2200, highlight: null },
        ]),
        fact("A push at 9 pm.", "If nobody marks the bins out, a push comes at 9 pm."),
        play("Read the days.", "Type the days, read the council calendar from a photo or PDF, or read Home Assistant's Waste Collection Schedule.", [
          { at: 200, show: { b: "bins-setup" } },
          { at: 200, pop: "b" },
          { at: 600, highlight: at("b", m("bins-setup", "ha")) },
          { at: 2600, highlight: null },
        ]),
        fact("On the calendar.", "Collection days show in Calendar."),
      ],
      a: "home-bins",
      b: "bins",
    },
    {
      title: "Home care",
      features: [
        point("Jobs on a schedule.", "Smoke alarms, aircon filters, gutters. Each job repeats on its own schedule and can have a person.", at("a", m("setup-care", "smoke"), true)),
        point("Due soon first.", "The list shows what is overdue and what is due in the next 30 days.", at("a", m("setup-care", "aircon"), true)),
        point("Suggestions.", "Pick from a list of common jobs. Hide the ones your home does not have.", at("a", m("setup-care", "suggestions"))),
        fact("Reminders.", "A reminder comes a few days before each job is due."),
        fact("Seasons.", "A job can come once a year in the month you pick, such as before summer."),
      ],
      a: "setup-care",
    },
  ],
};

export const NATIVE_STORY: Story = {
  id: "native",
  room: "home",
  name: "Android",
  label: "The Android app: the Skylight widget on the home screen, the share sheet, notifications, offline reads and haptics",
  steps: [
    {
      title: "A widget, the share sheet and offline reads",
      features: [
        fact("Skylight widget.", "Upcoming by day on the Android home screen, with the day's count, the weather, and a tap to add."),
        fact("Share sheet.", "A link or a photo shared from any app goes to the tile you pick."),
        fact("Notifications.", "When a task is assigned to you, due, or commented on."),
        fact("Offline.", "Reads work without a connection. Writes sync after."),
        fact("Haptics.", "A pulse on every tick, swipe and commit."),
      ],
      a: HOME_SCREEN,
      b: "home",
    },
  ],
};

/** Every module on one stage, a chip each: Home first, the Android app last. */
export const STORIES: readonly Story[] = [HOME_STORY, CAPTURE_STORY, GROCERIES_STORY, CALENDAR_STORY, RECIPES_STORY, SHOPPER_STORY, OCCASIONS_STORY, REWARDS_STORY, ASSISTANT_STORY, MCP_STORY, COSTS_STORY, DOCUMENTS_STORY, CHECKLISTS_STORY, HOUSE_STORY, NATIVE_STORY];

/**
 * The household page's tiles: every story but the ones for people who run a
 * server (MCP) or that only work in Australia today (Shopper's price sources).
 * They play on the Tiles page.
 */
export const HOUSEHOLD_STORIES: readonly Story[] = STORIES.filter((s) => s !== MCP_STORY && s !== SHOPPER_STORY);

/**
 * The front page's use cases (Guy's pick C, Dec 10): what a person wants, said
 * the way a person says it, with the facts in the small steps. Each one is
 * built today and plays on screens the shoot already measured.
 */
export const CHAIN_STORIES: readonly Story[] = [
  {
    id: "chain-dinner",
    tint: "groceries",
    room: "recipes",
    name: "Dinner",
    label: "Plan dinner, shop once: a recipe from a photo or the Assistant, its missing ingredients on the grocery list, and the shop in Costs",
    steps: [
      {
        title: "Plan dinner, shop once",
        features: [
          fact("Get the recipe in.", "Snap a cookbook page, or ask the Assistant to save one from a link."),
          point("Add missing.", "One tap puts the 2 missing ingredients on the list, in their aisles, each with the recipe's name.", at("a", m("recipe-lasagne", "addMissing"))),
          point("The shop lands in Costs.", "Done writes the trip to Costs as one line, in the Groceries budget.", at("b", m("costs-groceries", "trip"), true)),
        ],
        a: "recipe-lasagne",
        b: "costs-groceries",
      },
    ],
  },
  {
    id: "chain-renewals",
    tint: "tasks",
    room: "documents",
    name: "Renewals",
    label: "Know what's coming up: warranties, policies, leases and contracts keep their end dates, with a to-do before each one and the fee in Costs",
    steps: [
      {
        title: "Know what's coming up",
        features: [
          point("End dates.", "A warranty, an insurance policy, a lease or a gym contract keeps its end or notice date.", at("a", m("documents", "warranty"), true)),
          fact("A to-do in time.", "Tasks gets a reminder two weeks before each one ends, or before the lease notice date."),
          point("A cost too.", "A contract fee or a policy premium is a line in Costs.", at("a", m("documents", "gym"), true)),
        ],
        a: "documents",
      },
    ],
  },
  {
    id: "chain-upkeep",
    tint: "coral",
    room: "setup",
    name: "Recurring upkeep",
    label: "Keep track of the boring tasks you keep forgetting: home care jobs on a schedule, a to-do when each is due, and the next date set when you tick it",
    steps: [
      {
        title: "Keep track of the boring tasks you keep forgetting",
        features: [
          point("Pick the jobs.", "Clean the aircon filters every 3 months. New smoke alarm batteries every year.", at("a", m("setup-care", "suggestions"))),
          point("A to-do when it is due.", "On the day, or up to two weeks before. It shows on Home and in Calendar.", at("a", m("setup-care", "smoke"), true)),
          fact("Tick it.", "The job moves to its next date by itself."),
        ],
        a: "setup-care",
      },
    ],
  },
  {
    id: "chain-budget",
    tint: "costs",
    room: "costs",
    name: "Budget",
    label: "Keep an eye on your budget: each shop is a cost, Worth a look says when groceries run ahead of usual, and a weekly note says what the month is on track for",
    steps: [
      {
        title: "Keep an eye on your budget",
        features: [
          point("Each shop is a cost.", "Done writes the trip to Costs, in Groceries.", at("a", m("costs-groceries", "trip"), true)),
          point("Against your usual.", "Worth a look says when Groceries runs ahead of its usual pace this month.", at("b", m("costs", "worth"), true)),
          fact("The month ahead.", "A weekly note says what the month is on track for."),
        ],
        a: "costs-groceries",
        b: "costs",
      },
    ],
  },
  {
    id: "chain-birthday",
    tint: "groceries",
    room: "occasions",
    name: "Birthdays",
    label: "Keep it a surprise: gift plans for a birthday, hidden from the person they are for, with a price watch and the gift in the budget",
    steps: [
      {
        title: "Keep it a surprise",
        features: [
          point("Kept from Noa.", "Noa does not see the plan, its gift ideas or their price watches.", at("a", m("occasions-noa", "kept"), true)),
          point("Watch the price.", "A gift idea can go on the Shopper watchlist, kept from the same people.", at("a", m("occasions-noa", "watching"), true)),
          fact("In the budget.", "A bought gift is a Budget line named Gift until the day has passed."),
        ],
        a: "occasions-noa",
      },
    ],
  },
  {
    id: "chain-tickets",
    room: "documents",
    tint: "tasks",
    name: "Tickets",
    label: "Snap the ticket, skip the typing: a ticket fills in the event, its price goes to Costs, and the ticket stays with the event",
    steps: [
      {
        title: "Snap the ticket, skip the typing",
        features: [
          fact("Snap or share it.", "A ticket photo or PDF fills in the event: title, time, place and price."),
          point("In the budget.", "The price goes to Costs as Going out.", at("a", m("readme-event-ticket", "budget"))),
          point("Kept with the event.", "The ticket sits in Documents and opens from the event.", at("b", m("readme-documents-tickets", "eventTickets"), true)),
          fact("Leave on time.", "A push says when to leave, from the travel time."),
        ],
        a: "readme-event-ticket",
        b: "readme-documents-tickets",
      },
    ],
  },
  {
    id: "chain-lease",
    room: "documents",
    tint: "coral",
    name: "Lease",
    label: "Give notice on time: the lease in Documents, its dates in the home profile, and a to-do before the notice date",
    steps: [
      {
        title: "Give notice on time",
        features: [
          point("Add the lease once.", "The lease goes in Documents. Its end date and notice period go in the home profile.", at("a", m("readme-documents-lease", "leaseCard"))),
          point("A to-do in time.", "Tasks gets \"Renew the lease or give notice\" before the notice date.", at("b", m("readme-tasks-lease", "leaseTodo"), true)),
          fact("The dates on the to-do.", "It says when the lease ends and how many days of notice you give."),
        ],
        a: "readme-documents-lease",
        b: "readme-tasks-lease",
      },
    ],
  },
  {
    id: "chain-ask",
    room: "assistant",
    tint: "groceries",
    name: "Just ask",
    label: "Text it like a housemate: a message to the house bot on Telegram puts items on the grocery list, and the household sees it",
    steps: [
      {
        title: "Text it like a housemate",
        features: [
          point("Message the house bot.", "\"We need milk and eggs\" on Telegram, or in the app.", at("a", m("assistant-telegram", "noa"))),
          point("Say yes.", "Once you OK it, the milk and eggs go on the grocery list.", at("a", m("assistant-telegram", "groceries"))),
          fact("Everyone sees it.", "The message shows in the household thread."),
        ],
        a: "assistant-telegram",
      },
    ],
  },
  {
    id: "chain-week",
    room: "recipes",
    tint: "tasks",
    name: "Dinner plans",
    label: "Let it plan the week: the Assistant fills the empty nights from your recipes, and the missing ingredients go on the list",
    steps: [
      {
        title: "Let it plan the week",
        features: [
          point("Draft my week.", "The Assistant fills the empty nights from your recipes and what is in the house.", at("a", m("recipes-week", "draft"))),
          fact("Busy nights.", "A dinner out on the calendar shows on its night."),
          point("One tap.", "Say yes, and the missing ingredients go on the list.", at("b", m("readme-assistant-week", "addCard"), true)),
        ],
        a: "recipes-week",
        b: "readme-assistant-week",
      },
    ],
  },
];

/**
 * Work together (HOUP-877, Guy's pick A on the mentions page, Dec 11): the
 * things a household does with each other, each built today. Waiting on joins
 * once it ships (HOUP-837).
 */
export const TOGETHER_STORIES: readonly Story[] = [
  {
    id: "together-tag",
    // The mock's colours: a mint stage with pink marks.
    tint: "groceries",
    room: "tasks",
    name: "Tag someone",
    label: "Ask right on the to-do: type @ in a comment to tag someone who can see it, and they get a push that opens the to-do at your comment",
    steps: [
      {
        title: "Ask right on the to-do",
        features: [
          point("Type @.", "Pick someone who can see the item, in any comment.", at("a", m("tasks-tag", "tag"))),
          point("A push for them.", "It opens the to-do at your comment.", at("a", m("tasks-tag", "comment"), true)),
          fact("Only people who can see it.", "A Just me to-do has no one to tag."),
        ],
        a: "tasks-tag",
        b: {
          node: <LockScreen time="7:42" title="Ava tagged you · Book the plumber" body="@Noa can you let him in on Monday? I am at work till 6." />,
          label: "Noa's lock screen with a push from Rooftap: Ava tagged you on Book the plumber",
        },
      },
    ],
  },
  {
    id: "together-who",
    tint: "tasks",
    room: "tasks",
    name: "Who does what",
    label: "Split the chores: put one person or several on a to-do, and each person sees what is theirs",
    steps: [
      {
        title: "Split the chores",
        features: [
          point("Who.", "Put one person or several on a to-do or an event.", at("a", m("tasks-who", "gate"), true)),
          fact("Mine.", "The Mine filter shows only what is yours."),
          fact("On Home.", "The day's count is for you and for the household."),
        ],
        a: "tasks-who",
      },
    ],
  },
  {
    id: "together-just-me",
    tint: "home",
    room: "tasks",
    name: "Just me",
    label: "Keep some things to yourself: a Just me to-do shows only for you, in the same list as the household's",
    steps: [
      {
        title: "Keep some things to yourself",
        features: [
          point("Just me.", "Only you see a Just me to-do. The lock marks it.", at("a", m("tasks-just-me", "dentist"), true)),
          point("In the same list.", "It sits with the household's to-dos, so you keep one list.", at("a", m("tasks-just-me", "gift"), true)),
        ],
        a: "tasks-just-me",
      },
    ],
  },
  {
    id: "together-list",
    tint: "coral",
    room: "groceries",
    name: "One list",
    label: "Shop from the same list: everyone adds to one grocery list, and it is up to date on every phone",
    steps: [
      {
        title: "Shop from the same list",
        features: [
          point("Everyone adds.", "The whole house adds to the same grocery list, sorted by aisle.", at("a", m("groceries-aisles", "lemons"), true)),
          fact("On every phone.", "What one person adds or ticks shows on the others."),
        ],
        a: "groceries-aisles",
      },
    ],
  },
];
