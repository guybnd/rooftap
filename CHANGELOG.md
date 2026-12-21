# Changelog

Rooftap's notable changes, newest first. Versions follow [semver](https://semver.org): a minor version for new features, a patch version for fixes.

The Android app also gets over-the-air updates between releases, so a release is cut when the app needs a new APK (new native code) or at a milestone. Each release and its APK are on the public repository's Releases page.

Each change people would notice gets a `whats-new/` entry (see `whats-new/README.md`), which the app also shows after an update. When cutting a release, `node scripts/whats-new.mjs changelog` prints the entries since the last one as lines for its section. Credit outside contributors with their GitHub handle.

## Unreleased

## 1.6.0 (2026-12-21)

This release ships a new APK for the speed work: smoother page moves, faster switches back to Home, and a fix for the app closing on start on some phones. It installs over 1.5.0.

- The app no longer closes on start. On some Android phones the app could close right after it opened, while it drew a soft glow behind a page. It now starts as it should.
- A quick tap on a tab stays a tap. On the phone, a quick tap on the bottom bar sometimes opened the tab picker when a page was slow to load. Now the picker opens only when you hold the tab.
- Shorter list of recent changes in About. Each release in Settings > About now shows its five newest changes. Tap Show more to see the rest.
- Settings opens its About tab at once. On the phone, About in Settings now shows straight away. The long list of recent changes fills in below while you read.
- Costs settles faster when you open it. Costs now draws once when you open it. Comment counts, the Money helper's count and a fresh bank read no longer make the whole page draw again.
- Record a speed profile in About. Settings, About now has a CPU profile row. It records what the app does for 10 seconds. It saves a file to Downloads, so we can find and fix slow spots on your phone. It works from the next app update.
- Documents opens with your files at once. Documents now shows the files on your device the moment it opens. It no longer shows "No documents yet" first while it checks the server.
- The app answers sooner when you open it. When you come back to the app, your lists now refresh one at a time after the page shows, so taps work at once. A fresh start also checks your sign-in while the app loads.
- A calmer first minute after opening the app. On the phone, the app now gets three pages ready in the background after it opens, not six. Taps in the first seconds after opening wait less.
- A new install opens to sign in again. On a new install, the app stopped on "This screen tripped" at its first launch. It now opens to the sign-in screen.
- Pages open sooner the first time. On the phone, a page you open for the first time draws as soon as the old page moves away. The pause before it is gone.
- Groceries opens faster the first time. On the phone, each grocery row now draws less when the list first opens. The price editor and the hold fill appear only when you use them.
- Home shows at once when the app starts. After a fresh start, Home now shows everything at once. The blocks no longer come in one by one, so you see your day sooner.
- Faster switches back to Home on Android. Android no longer reads every item on the screen after each change, and icons no longer report their place to the animation engine for nothing. Switching to Home does far less work. This comes with the next app update.
- Home opens faster. When you open the app, Home now shows the top of your day first. The rest of the list and the tiles follow right after, so you see Home sooner.
- Lists and Home do less work when data changes. When something syncs, only the parts of a page whose own items changed draw again. Pages also read their lists faster, so Home and long lists keep up better.
- The logo stays until Home is ready. When you open the app from closed, the logo now stays up until Home is ready, so you never see a half-built page. Home's code also loads while the app starts, so it shows sooner.
- See how much memory the app uses. Settings, About and updates now shows how much memory the app holds on this phone, and how much of it is your saved lists.
- See how fast pages open. Settings, About and updates now lists your last page switches on this phone, with how long each one took to show.
- Smoother page moves. On Android, the stickers that move when you switch pages now draw with less work per frame, so the move runs smoother. This comes with the next app install, not an automatic update.
- Smoother switches to and from Home. On the phone, a tap on the bar no longer waits while Home draws itself again. Grocery and document rows also stop drawing again when nothing in them changed.
- Home shows right away after a theme change. After you changed the theme in Settings and went back, Home could stay blank for a few seconds. It now shows at once.
- The Assistant knows everyone by name. Ask the Assistant to give Sam a to-do, and it now finds Sam from the name, in any case. The same goes for who an event is for and who cooks tonight.
- Home shows everything after a slow start. After a slow start, Home sometimes left blank space in place of the count, the today bar, the big card and the list. They now show every time.
- See how long the app takes to start. Settings, About and updates now shows how long the last start took to reach Home, step by step. It helps us make the app open faster.
- Sounds, and a switch to turn them off. Sending a comment now makes a short, quiet sound, and so does a reply that comes in. Turn the app's sounds off in Settings, under Sounds.
- Back to the first card. On the last big card on Home, the button under it now says Back to first. Press it and the cards start again from the first one.
- A page for each car. See when the rego runs out, from the rego paper in Documents. Fuel and service come from Costs, the mechanic from Contacts and the oil check from Care. Switch it on in Settings > Tiles.
- Comment notifications open the comment. Tap a notification about a new comment on a to-do and the to-do opens with its comments, at the new one. Before, it opened To-dos with nothing open.
- Sending a comment feels like a chat. Press Send and your words fly up into the list, with a small tap as they land. Comments now read oldest first, with the newest by the box, and a reply from someone else slides in while you look.
- Home shows everything with animations off. On a phone with animations turned off, Home now shows the to-do count, the today bar and the card for the next thing. Before, these parts stayed blank.
- Tap a to-do to open it. A tap on a to-do now opens it, with the whole title, the details and the comments. A to-do with a checklist still opens just its checklist. Hold a to-do to see its quick moves, as before.
- Drag along the today bar to pick a card. On Home, you can now drag your finger along the today bar. The mark follows your finger, with a small tick on each to-do. Let go, and the big card goes to that to-do.
- The bar's mark moves with the card. On Home, the mark on the today bar now moves at the same time and speed as the big card. It also follows your finger when you drag the card. On the web, a run of Next presses no longer leaves the cards a step behind.
- The bar above the big card points at it. On Home, the bar above the big card now marks the card you see. The mark has a thick outline and a small pointer down to the card. The mark slides along the bar as you move between cards.
- The bar's pointer fades as you scroll. On Home, the small pointer from the today bar to the card now fades as you scroll down. It no longer points at a card you can not see.
- The bar above the big card moves in a straight line. A tap on the bar above the big card on Home now moves through the cards in the direction you tapped. Before, it could run backwards and jump from the last card to the first on the way.
- The to-do sheet shows what is filled in first. When you open a to-do, the details you filled in come first, with the whole note, the files and the newest update in view. Empty details wait below under "Not set". Done, Tomorrow, Later and Comment sit under the title.
- To-do sheet opens without a colour flash. When you open a to-do, its list of details is now white from the start. It no longer shows blue for a moment while files load.
- Long titles show two lines. A long to-do or item title now shows two lines in a list before it is cut off. You can read most titles without opening them.
- Add a comment from the hold menu. Hold a to-do, cost or setup item and "Add a comment" sits right under Mark done, so a comment is two taps away. On the main Costs list too.
- All clear steps aside by itself. When you finish the last thing of the day, the All clear sticker now peels off after a few seconds, so you can read what is next up under it.
- The Assistant can read and file your documents. Ask the Assistant what a filed PDF says, such as the excess on a policy, and it reads the file for you. It can also file a PDF or a picture into a folder you name, and the row then says the Assistant added it.
- The newest comment shows on the row. A to-do, cost or setup item with comments now shows its newest comment under the row. It is pink with a dot until you read it. Tap it to open the comments.
- Comments open over the list. Tap a to-do, cost or setup item's comments and they open in a sheet over the list, with the box at the bottom. Close it and you are back where you were.
- Contacts for brokers and agents. Keep the broker, agent or provider you call in one place, with their phone, email and office. Link them from a to-do or a policy, and the Assistant can find and add them too. Switch it on in Settings > Tiles.
- Dates in your home's style. Dates and times now follow the country you chose for your home. A home in Australia sees "11 Dec" and "3:30 pm", and a home in the US sees "Dec 11" and "3:30 PM".
- Files on to-dos and policies. A to-do and an insurance policy now have a Files row. Attach a new file or pick one from Documents, and tap a file to open it. The Assistant can link files too.
- Budget, Bills and Groceries open faster. Tapping one of the three chips under the card on Home now shows its list sooner.
- Budget, Bills and Groceries under the card. Budget, Bills and Groceries now sit under the Now card with two lines each, such as the next bill and what is left to buy. Tap one to switch the list below it. The card and the day bar stay in place.
- Screenshots of a new home are saved. When you add a home with screenshots of the listing, the screenshots now show up in its photos. Before, they were lost.
- A tidier top of Home. In the Pop look, the weather and today's tips now share one band under the date. The count and who has what sit under it on one line. When you scroll, the band folds into the bar at the top.
- A calmer top of Home. The weather now sits in one quiet row with the settings button beside it, and today's date shows under your to-do count, so the count is the first thing you see.
- Joining with an email now confirms it first. When you join a home from an invite link with your email, Rooftap sends you a link to confirm the email first. Then you sign in and join. A username still joins at once.
- Keep a file to yourself. Turn on Just me on a document and only you can see or open it. My files, at the top of Documents, lists all your Just me files.
- Dates use your own day. Early in the morning in Australia, a new invoice on the phone could start on yesterday's date. A reminder for something that expires soon could also show as due yesterday. Both now use today where you are.
- See new comments at a glance. Comments someone else left since you last looked are marked New, and Home lists them in a New comments card. Tap one to read it and reply.
- The card on Home no longer goes blank. After you finished or undid a to-do, the card at the top of Home could turn empty a few seconds later. It now keeps showing what is next.
- Doodles behind your pages. By day, each page now has a few marker doodles behind it in that page's colours, like the ones on our website. You can turn them off in Settings, under Appearance.
- Places for flats you let or rent. Each flat or house gets a page. Rent and mortgage come from Costs, the lease from Documents, tenants from Contacts, and a grid shows which months the rent came in. Switch it on in Settings > Tiles.
- A new date picker. Dates now open on a calendar with the picked day as a bright sticker. Quick chips pick Today, Tomorrow, Next week or Next month in one tap.
- Tag someone in a comment. Type @ in a comment on a to-do, a cost or a setup item and pick a name. They get a notification that opens the to-do at your comment, and on Android they can reply from the notification.
- See your day in one bar. The bar under your to-do count now shows each thing for today in its own colour: done, late or due today. Tap a part of the bar to bring that card up, or hold the bar to see what the colours mean.
- To-do dates update right after a snooze. After you snoozed a to-do or changed its date, the row could keep showing the old date until you left the list. It now shows the new date at once.
- Updates and Waiting on. To-dos and insurance policies now keep dated updates, and can say who they wait on and for how many days. A to-do that waits on someone moves to Waiting on others at the top of To-dos, and it stops counting as overdue.
- Smoother app start. The launch logo now stays until the app is ready and no longer flashes back after it fades. Under Graphite, the soft light at the top of Home also runs on behind the header, with no hard line.
- Every page moves in the same way. In the Pop and Graphite looks, a page now moves in however you open it. Long lists like To-dos and Recipes move in with the page and no longer pop in at once.
- Hold a to-do for quick moves in Graphite. In the Graphite look, hold a to-do to lift it. Round buttons for Done, Tomorrow, Edit and Assign rise under it.
- The Now card is a deck in Graphite. In the Graphite theme, the next things to do peek under the Now card. Swipe the card sideways to see the next one, and finished cards fly up and away.
- Swipes light up in Graphite. In the Graphite theme, a swiped to-do slides over a dark well. Its icon lights up in green or blue once the swipe will count, and the row flies off when you let go.
- The Graphite weather pill keeps its place. In the Graphite look, Home now shows the weather pill from the start while the forecast loads. The pill no longer pops in a few seconds after the rest of the page.
- Page headers fit a narrow window. On a narrow browser window, the Bins and Shopper headers no longer cut their words short or push a button off screen. The buttons move to their own row when they do not fit.
- The top of Home is tighter. In the Pop look, today's count now sits beside "to do today", and the weather sits at its own size on the right. The top of Home no longer leaves a big empty space around them.
- The folded corner of a swiped row shows whole. In the Pop look, when you swipe a row on Home, the white strip that folds back is no longer cut off above the bottom of the row. On a white row the strip is light grey, so you can see it.
- Settings tabs, Costs boxes and switches press like buttons. In the Pop look, the Settings tabs, the recent spending boxes in Costs and the picked option in a switch now sink when you press them, the same as every other button. Before, they snapped flat or did not move.
- Menus in sheets look and press the same everywhere. The Costs hold menu and More menu, the checklist menu and the grocery item menu now use the same rows as the other menus. Costs rows get their icon chips, and the More menu rows press like any other row.
- A swiped row's colour fits the row. When you swipe a row in any list, the colour behind it now fills the row's whole place, with the same corners as its card. The row no longer slides past its card, and its text no longer shows the colour through it.
- Pages rise into place in the Graphite look. In the Graphite look, the page you leave now fades out when you switch tabs. The new page builds itself up one card at a time, and its edge light comes on after it lands. The app's first page opens the same way.
- All clear shows after a day with events. You finish your last to-do and Home now shows All clear, even when an event from earlier today is already over. Before, that event held the moment back.
- All clear for any last item. All clear now shows when the last thing you finish today comes from another part of the app, such as bin night.
- Theme list stays on screen. On Android, the theme list in Appearance went blank after you left Pop for another theme. It now shows every theme.
- The Add sheet floats as a card. In the Pop look, the Add sheet now floats a little above the bottom of the screen as a card with an ink border and a drop.
- Action bars sit at the foot of the screen. On the home care starter list, the Add buttons now sit just above the tab bar. They no longer cover the middle of the list. The Select bars in Groceries, Setup and Documents sit in the same place.
- The folded Home header no longer lets the page peek above it. After a quick scroll, a thin strip above the folded header could show the page under it. The header now sits flush under the status bar.
- The weather on the folded Home header. In the Pop look, the weather on the slim Home header now shows a small chart of the next hours next to the temperature. A tap anywhere on the slim header takes you back to the top.
- The Graphite Home header folds as you scroll. In the Graphite look, the big Home header now folds into a slim bar as you scroll. The bar keeps your count, a small chart of the next hours and the temperature. A tap anywhere on the bar takes you back to the top.
- Graphite theme preview. A new night theme called Graphite is in Appearance as a preview. It has matte black cards and a coral accent. Its own motion comes in later updates.
- Hold a to-do to open its full sheet. Holding a to-do, or pressing More after you lift it, now opens the same to-do sheet as a tap. The sheet also has Snooze, Checklist, Comments and Mark not done.
- Pages show their shape while they load. A page with nothing saved on your device now shows the outline of its cards and rows while it loads. The old spinner is gone. When the content comes, it lands in place.
- Long titles show from the first word. A long title in a to-do or other item sheet now wraps onto more lines. Before, the sheet showed only the end of it.
- Pages land sticker by sticker. In the Pop look on the phone, a page that opens for the first time lands sticker by sticker. Each sticker drops in from just above its place.
- Home's header folds into a bar. In the Pop look, Home's big count folds into a slim bar at the top as you scroll. The count and the weather stay in view.
- Hold a to-do and it lifts off the page. In the Pop look on the phone, hold a to-do on Home and it comes up off the page with its moves around it as stickers: Done, Tomorrow, Mine and More. Slide onto one and let go, or let go and tap one.
- The peel folds like paper. In the Pop look, a pulled row now stays in its place and folds back along a slanted line. The commands spring up as the fold reaches them, and Done lands as a stamp in the middle of the row.
- Moved to-dos land where they belong. A to-do you send to Tomorrow now lands in its place by time. When nothing is due tomorrow, the Tomorrow line appears for it. A finished to-do peels off and then comes back faded at the end of its day.
- Sheets grow out of what you tap. In the Pop look on a phone, a sheet now grows out of the row or card you tap. The roof button flies up into the Add sheet and sits at its top.
- The count rolls as the Done stamp hits. In the Pop look on the phone, finishing something on Home rolls the count at the moment the Done stamp hits. Its row leaves the list at the same moment.
- Switches in the Pop look. On and off switches now match the Pop look. Each one has a big round knob with a tick or a dash, and it springs across when you flip it.
- A new time picker. Times now spin on big number drums with a bright band on the picked time. The morning summary also has quick times to tap, such as 7:00 and 7:30.
- Card text reads clearly at night. At night, the words on the bright Home cards are dark again. The big card's title and count and the Budget and Groceries tiles are easy to read. Grocery rows stay dark in Graphite.
- Renaming a long title shows all of it. When you tap a title to rename it, a long title now wraps onto more lines. Before, the field showed only the end of it.
- Tonight's meal reads clearly at night. At night, row titles on bright Home cards are dark ink. The Tonight card now shows its meal name clearly on the pink card.
- Pages open at once after the app starts. On the phone, the pages in your tab bar and the ones you opened last now get ready in the background after the app starts. The first time you open one, it shows at once instead of an empty page.
- Try the Assistant free during the beta. Every household can now use the Assistant and photo reads during the beta. Each household gets a small monthly allowance, about five messages a day. It starts again each month, and your own AI key removes the limit.
- More colour on Documents, Tasks, Occasions and Calendar. Documents is now cobalt, with a colour per file type and a band on expired files. Late and today's tasks fill like Home, events are coloured stickers, and Occasions numbers sit on soft colours.
- Add again what you bought before. When you type in an aisle's add field, items you bought before show up under it. Tap one to put it back on your list. An item already on your list is not added twice.
- Faster Home on your phone. Ticking or adding a to-do on Home now redraws only that row and the count. The tiles, menus and the Add sheet stay as they are, so taps feel quicker.
- A morning summary of your day. Each morning you get one notification with what is on today: weather, events, to-dos due and overdue, bins and dinner. Change the time or turn it off in Settings under Notifications.
- Clearer details on coloured task rows at night. On a late or today task at night, the small dot between a row's details is now dark, so it no longer fades into the colour.
- Rooftap asks to send you notifications. After you sign in, Rooftap now asks once to send you notifications. Then you hear when a task is yours or an event is close. You can change them any time in Settings.
- Person colours that stand apart. Each person in your home now gets a clear colour in the order they joined: mint, purple, pink, then yellow and cyan. Avatars and the colour tab on each to-do match.
- All clear is stamped on Home. In the Pop look, finishing the last thing on today no longer takes over the screen. Home stays where it is and a big All clear sticker is stamped across it, with your streak under it. Tap it to take it off.
- Flick through the big card on Home. In the Pop look, Home's big card is now a stack. Flick the top card away for the next one, or pull the other way to bring one back. A finished card gets a Done stamp, then peels off.
- The big card is a stack on the web too. In the Pop look on the web, Home's big card is now a stack, as on the phone. Drag the top card away for the next one, or use the arrows. A finished card gets a Done stamp, then peels off.
- Holding a row has some weight to it. In the Pop look, holding a row no longer fills it with colour. The sticker shakes where it is, the buzz builds under your finger, and it pops free and lifts off the page.
- Pages sweep the way you tapped. Changing tabs sweeps the page's stickers off to one side, one after another. The new page's stickers land from the side you tapped. The Plain animation speed in Settings turns this off.
- Pulling a row peels it back. In the Pop look, pulling a row lifts that side of the sticker and its commands are stamped on the tray under it. Let go with one showing and it runs, the way it always has. Pull further and the line stays open for a tap.
- Two commands under a pulled to-do. On the phone, pull a to-do further and the line stays open with a second command: Mine on the right, Later on the left. A tap picks one.
- Buttons and cards sink when you press them. In the Pop look, a button, a Home row or the big card now sinks onto its shadow when you press it. It springs back up when you let go. A scroll or a swipe does not press it.
- A new to-do is slapped onto the list. A to-do you add from the Add sheet lifts off the field as a sticker and flies to Home's list. It slaps into its place, the rows under it get a nudge, and the count rolls.
- The tab bar moves with you. Tapping a tab drags the marker across the bar to it, and the tab's icon hops. The bar takes the new page's colour from under that tab.
- Easier to see who shares a to-do. A to-do for more than one person now shows one block for each person in the colour tab on its left. A dark line sits between the blocks. Close colours no longer blur together.
- Menus slide in again. The hold menu on a to-do and the to-do editor appeared at once. They now slide up from the bottom. All sheets now start their slide once they are on screen, so you see the whole slide.

## 1.5.0 (2026-12-06)

This release ships a new APK for the Pop home screen widget, the new Rooftap mark on the home screen and a fix for a storage library on some phones. It installs over 1.4.0.

- A bold new look. Rooftap now wears Pop by day: bold colours for each page, sticker buttons and marker strokes on the big numbers. At night it turns to Vapor, dark purple with bright blocks. You can switch back to Ember in Appearance.
- Pop gets its own night look. At night, Pop now turns dark purple with bright neon cards and stickers, in place of the Ember night look. Lists stay calm purple panels, so they are easy to read in the dark.
- The home screen widget in Pop. In the Pop look the home screen widget now wears comic stickers. You get the number on a marker stroke, bold headings and outlined chips, with the purple grid at night. It needs the new app version.
- A new Rooftap mark. Rooftap has a new mark: a chunky coral roof on a yellow tile. You see it on the add button, in the Assistant and on the web tab. The phone's home screen icon changes with the next app update from the store.
- Marker sketch, a new look. A hand-drawn theme: ink outlines, boxes coloured in with each tile's marker, and a bold dark mode. Pick it in Settings under Appearance, on the web or the phone.
- Ticked items get scratched off. When you tick a checklist item, a marker scratches it off where it is. A few seconds later it moves down to Completed. Untick it before then and it stays.
- Edit recipe steps right on the recipe. Tap a step to change it, hold one to move it, and swipe left to delete it. Add steps at the bottom, paste a whole method at once, and tap a time in a step to make it a timer.
- Costs reads like a dashboard. Costs now opens with your usual month, bills due soon, the category that moved most and your subscriptions. Each category shows its trend. Pick and order the panels from the More menu.
- Insurance shows what your cover costs and where the gaps are. Insurance now leads with a year on cover. It shows the monthly cost, price changes, total excess, what cheaper quotes save, a 12-month timeline, and a map of who and what is covered.
- Occasions shows the year and each person. Occasions now shows the year on one line, a card for each person with their budget and gifts so far, and what still has no gift.
- Rewards shows what each card gets you. Each card in the wallet now shows its best perk, its live perks and the kinds of shop it works at. A new list names the best card for each kind of shop.
- Report an Assistant reply. If a reply from Rooftap is wrong or not OK, tap Report under it. You can say what was wrong, and the people who run your server see it.
- The Assistant gets event days right. The Assistant now reads calendar events in your own time zone. Before, it could put an afternoon event in the morning or on the day before. Events it adds for you also land at the time you said.
- Just me to-dos leave other phones. When you make a to-do Just me, it now goes away for the rest of your household too. Before, their app kept showing it.
- Helpers moved out of page headers. Hold the round button at the bottom on Groceries, Tasks, Costs, Recipes or Occasions and let go to open that page's helper. Its count of things to look at is in the page's More menu.
- Clearer pick-one switches. Switches such as To buy or All items are now one joined bar. The option you picked is filled in and looks pressed down.
- Easier to read at night. At night, text on bright cards is dark and clear. Buttons, the Groceries add field, task ticks and checklist bars show up well.
- Checklist rows have a menu and a drag handle. Right-click or hold an item to move or delete it. In your own order, drag the handle at the end of the row. The arrows and bin on every row are gone.
- Category changes compare with real months. The change next to each category now compares with months your bank data covers. Before, months from before you linked your bank counted as usual, so a category could show a huge rise.
- Demo sign-in works again. The public demo account now signs in with the password on the website.
- Home cards on a wide screen keep their edges. On a wide screen, Groceries and other cards with a set height now scroll inside their own frame, and Upcoming shows every day in full.
- Helper chats stay open when you switch. Switching between helpers in the chat pop-up no longer makes the chat disappear on its own.
- New icons and pictures in Pop. Pop draws its tiles with new two-tone icons. A to-do about the dentist, the bins or a birthday now shows a matching picture. You can turn the pictures off in Appearance.
- Tidier Pop screens. Pages no longer scroll under the clock. Times use the normal font. The Home groceries tile has sticker rows and buttons, and the To buy switch looks pressed in.
- Pop, finished off. Bars, charts, fields, chips and cards now all wear the Pop look, the Home weather shows as temperature stickers, and familiar things like eggs, bills and subscriptions get their own pictures.
- A cleaner Pop look. Shadows now match their card, and only things you can tap have one. The picked option shows a tick. Meters show teal, yellow or red for how things stand. At night the big number glows and cards are calmer.
- Quieter rows and tiles. Rows only show a priority when it is High or Low, and no longer repeat what their icon says. Number tiles with nothing to report and flat trend lines stay hidden.
- Recipes always show where the steps go. A recipe with only ingredients now shows a Steps card with an Add steps button. Add the method and each step gets its own timers and cook mode.
- One add button and one tab switch everywhere. Every page adds with the same "+ Add" button, and every tab switch looks the same. Bin night's empty page and Home's weather line also say less.
- Bot API key and MCP server moved to Linked. Settings keeps them with your other links now. "What you get" is now "Which notifications", and "Section preferences" is now "Tile preferences".
- Care jobs show how close each one is. Each care job has a bar that fills as it gets closer to due. Care now also shows how many jobs you kept on time, who did them and a year of upkeep.
- Helpers open on today's brief. When you come back to a helper after a break, its chat now opens on today's brief. Older answers wait behind Show earlier, so last month's numbers no longer greet you.
- Tap a policy to see its card. Tap a policy to see its price, excess, renewal and quotes on one card. Swipe to the next policy. The ones that need a look come first.
- Choose the panels on Insurance. Tap the panels button on Insurance to turn charts on or off and change their order. Your choice is yours alone and follows you to every device.

## 1.4.0 (2026-11-30)

This release ships a new APK with the latest Expo patch updates. It installs over 1.3.0.

- Insurance is here. Keep every policy in one place and see the days until the next renewal. Premiums go into Costs, and a reminder goes on your tasks before each renewal. Turn it on in Settings > Tiles.
- Saving a gift no longer crashes Occasions. Occasions closed with an error right after you saved a new gift idea. New ideas now show at the end of the list straight away.
- Steadier lists while things sync. Lists that sort by name or date no longer close with an error when an item has not finished syncing. This covers more than 40 lists across the app, such as rewards, bins, costs and recipes.
- Faster after a break. Pages open faster when you come back to the app after a while. The app now checks each list for changes once, instead of once for every screen and row that shows it.

## 1.3.0 (2026-11-11)

This release ships a new APK: snooze task and event reminders straight from the notification. It installs over 1.2.0.

- Sign up, reset a password, delete an account. Make an account with your email, and get a link when you forget your password, where the server allows it. Delete your account in Settings, About. A home that you share stays with the others.
- The household chat keeps Just me items private. The household chat no longer shows Just me to-dos, events, Setup items or loyalty cards, even your own. Ask about them in your own chat.
- New households start with the everyday tiles. A new household now starts with Groceries, Recipes, Meal plan and Costs on, next to Tasks, Calendar, Documents and Checklists. Households that already chose their tiles keep them.
- An easier start for new homes. A new home now starts from a set of tiles in one tap, and can look around a sample home first. Home shows a short list of first steps for the first two weeks.
- Faster helper switching on the phone. Switching between helpers in the chat now updates the chat in place instead of building it again, so the new helper shows sooner. Switching to Rooftap also no longer opens the keyboard.
- Invite people with a link or QR code. Share one link or QR code, and the person joins your home. They can make an account on the same page, so they do not need one first.
- First week helps you set up Rooftap on iPhone. On an iPhone, the First week card on Home shows how to add Rooftap to the Home Screen. Once it is there, the card asks you to turn on notifications.
- Rooftap on iPhone, from the Home Screen. On an iPhone or iPad, add Rooftap to the Home Screen from Safari. It gets the Rooftap icon and name, and can send you notifications.
- The phone app opens on sign-in. On a first launch the phone app now opens on sign-in. If you run your own server, tap Use my own server under the form.
- Quieter empty screens. An empty Groceries list no longer offers to add an aisle. Empty Documents and Costs no longer suggest questions with nothing to answer from.
- Put several people on a to-do or event. Under Who, tap more than one face to make a to-do or event for several people. Each of them gets the reminders and sees it under Mine, and Home shows all their faces.
- Snooze a reminder from the notification. Task and event reminders on your phone now have snooze buttons, 1 hour, 1 day and 1 week to start. Pick your own in Settings. Bin night and time to leave get short ones.
- What's new opens on the latest release. The list of changes in Settings now shows only the newest release. Older releases fold to one line each, so tap one to see what it brought.
- Swap chats from the chat bubble. Hold the chat bubble still to see your other chats and switch to one, or close the bubble. On a computer, right-click it.
- Smoother chat on the web. The moving rainbow edge round the chat made the whole chat redraw on every frame. Now only the edge redraws, so switching helpers and scrolling the chat respond much faster in the browser.
- Choose who an event is for, and when to be reminded. An event can now be for one person in your household. Pick them under Who. Reminders now also offer 2 and 3 days before, and Custom sets any number of days up to 30.
- Home shows who an event is for. When you pick someone under Who on an event, Home now shows their face on the event row straight away. Before, it showed who added the event.
- Faster switching between helpers. The helper you tap in the chat now lights up at once, and a long chat opens on its latest messages. Tap Show earlier to see older ones.
- Fewer false load errors. A short network drop no longer leaves a "Couldn't load your household" bar on the screen. The app tries again on its own first. If it still fails, a small chip at the top says so and no longer covers the date.
- Move the chat bubble. Drag the chat bubble to move it out of the way. It snaps to the nearer side and stays where you leave it.
- Settings in colour. The Settings tabs are now five coloured tiles, and each setting has its own coloured icon. Connected is now called Linked.
- Terms and privacy at sign-in. The sign-in screen now links the Terms and the Privacy Policy of the hosted service. The Privacy page now also covers Assistant chats, bank feeds and where your data is kept.
- Change notes show in full. On the phone, the list of app changes now shows the short description under each title.
- Assistant settings in tabs. Assistant settings now open in tabs: General, Helpers, Memories, Spending and Connections. Each helper card shows who sees its chat and a full box for your notes.
- Answers show your real items. Rooftap now shows things you have, such as your list by aisle, as their real rows. You can tick and edit them in the chat. A helper's summary also stays above your questions.
- The chat bubble shows when a reply is in. When you leave a chat and it answers, its bubble or Back to chat pill now shows a dot and says who replied. Close the bubble with its small x; holding it no longer makes it vanish.
- Tidier chat answers and chat picker. Rows in an answer now span the whole chat, so they sit centred like the helper's own rows. When you hold the Rooftap button to pick a chat, the one you will open wears the rainbow outline.
- Deleted items stay deleted. When you delete something on one device, an older edit from another device that was offline no longer brings it back.
- Meet the Groceries helper. Tap the Rooftap mark on your shopping list. The helper opens on what this week's dinners still need and the things you usually buy again, and one tap adds each to the list. Then ask it to plan or trim the shop.
- Helper asks sit above the text box. In a helper chat, Catch me up and the other suggested asks now sit just above the text box. You no longer scroll down past the summary to find them.
- Smoother helper chats with rows you can swipe. Moving between Rooftap and a helper now swaps the chat in place. The brief uses your list's own rows, so you can swipe one away. The helper also offers new things you can add with one tap.
- The open helper wears the rainbow. In the row of helpers, the chat you have open now has the same rainbow outline as the chat card, so you can see which one is up.
- Helpers answer with rows. Helpers now show to-dos, bills and recipes as rows you can tick and open, not as a typed list. The row of helpers keeps its place when you pick one.
- Each helper has its own mark. A helper chat now shows the Rooftap roof over the helper's own icon, in its colour. You can tell at a glance which helper you are talking to.
- Helpers open at the top. A helper chat now opens at the top of its summary, not at the bottom. The chat also moves more smoothly when the keyboard opens.
- Quicker ways into your helpers. Hold the + and slide up to open a helper or Rooftap. In the chat, tap or swipe the row at the top to switch between them. After you open an item from a chat, a Back to chat button takes you back.
- Four new helpers for money, your week, dinners and gifts. Costs, Tasks, Recipes and Occasions now have their own helper chat. Each one opens on what needs you today, such as bills due, overdue to-dos, open nights or a birthday with no gift yet.
- Add a recipe without leaving the screen. Recipe in the + menu now opens the form over the screen you are on. Before, the screen behind went blank or you landed on Recipes. After you save, tap Open to see the recipe.
- Settings in five tabs. Settings now opens on five tabs: You, Home, Tiles, Connected and About. Each setting folds into one short row, so you can find it without scrolling, and a tap opens it.
- Share a helper chat with your household. In Settings, Assistant, owners can make a helper chat one the whole home shares, so anyone can add to the shop there. Each helper also takes short notes, such as where you shop.
- Modules are now tiles. Each part of Rooftap is now called a tile. Turn tiles on or off in Settings > Tiles. The people in your household are under Settings > Home.

## 1.2.0 (2026-11-07)

This release ships a new APK: ask the Assistant by voice with the phone's own speech recognition. It installs over 1.1.1 to 1.1.3.

- A fresh look for Ask Rooftap. The chat now greets you and suggests things worth asking, like planning dinners or adding everything for a recipe. Its edge glows in Rooftap's colours and spins faster while it thinks. Tap the mic to ask by voice.
- Connect a shared speaker safely. When you connect an app by signing in, you can now mark it as a shared device. Use it for a speaker the whole home can hear. It then leaves out gift plans, surprises and anything kept from someone.
- One cost line for each shop. A new payment from your bank sometimes made two cost lines for the same shop. The extra line was empty, but the Assistant could count it as a second payment. Each shop now gets one line, and the empty copies are removed.
- Deleted to-dos stay gone. Once a day, Home could show a list of blank to-dos with no title under No date. These were to-dos that you deleted. They no longer come back.
- A shorter Version card. About & updates now shows the app and the server on two rows, with the build details on one small line. The line names the update you run again, and you can long-press it to copy it.
- Bin days always save. Save in the bin days sheet now works while a council calendar or Home Assistant read is still running. A read that fails now shows a message, and the sheet does not stay stuck on "Reading".
- Checklists open again on the phone. A checklist with checked items could show "This screen didn't load" on the phone. It now opens, and checked items stay newest first.
- Crashes report themselves. When a screen does not load, the app now tells the people who run your server what broke. Reports never hold your name, household or items, and you can turn them off.
- Update your own server with one tap. If you run your own Rooftap server, About & updates can now install a new release for you. It backs up first and goes back to the old version if anything fails.
- Repeat a to-do on real calendar dates. A to-do can now repeat on the 1st of every month, the first Sunday, the last day, chosen weekdays or yearly. It can also stop on a date. Pick it from the Repeat list. The Assistant knows these repeats too.
- Save works on a home server without https. On a server you open by its local address over plain http, Save and Add did nothing in many sheets, such as bin days. They now work.
- Assistant tools listed by module. Settings now lists the tools an AI assistant can use module by module, in the same order as your modules.
- Import a bank statement. Any bank now works with Costs. Export a CSV statement from your bank and import it in Settings, Connectors. Your payments show in Costs next to your bills, and a newer statement adds only the new payments.
- Checklists from a template save every item. A new checklist from a template sometimes lost its items and showed a save error. Now the items save as soon as the checklist does. The date spinner arrows on a checklist work again.
- Click a checklist on Home to open it. On the web, a click on a checklist to-do in Upcoming now opens its items under the row, and a second click closes them. Long checklist items now show in full instead of being cut off.
- Deleted costs no longer come back. A cost you deleted on one device could still show on another and count twice in the month total. The app now checks for deleted items as soon as it opens.
- Home opens with your budget and names right away. Home now shows the budget you saw last time straight away, then updates it once your bank payments load. Names on Home also show at once, so they no longer read Former member while the app starts.
- Cleaner birthday rows on Home. Birthdays and other occasions on Home no longer show a blank person badge.
- Birthdays on Home. Birthdays and other occasions now show in Home's feed on their day, and on the home screen widget. An occasion you keep off the Calendar stays off Home too.
- Recent spending says when it leaves bills out. Today on the Costs Latest card no longer reads $0 with no reason when you paid a bill. A line under the totals now shows how much in bills it did not count.
- Search finds events, occasions and rewards. Search now finds your household's calendar events, your occasions and your rewards schemes. Type a store name to find the scheme that works there.
- Know when your server can update. If you run your own Rooftap server, the app now tells you when a newer release is out. About & updates shows what changed and how to update.
- Shopper opens on the web again. Shopper on the web no longer stays on Loading. Recipes in cook mode also stay saved in the browser between visits.
- Bin night on the widget. The home screen widget now shows "Bins out tonight" on bin night, next to your tasks. Tap it to open Bins.
- Widget ticks show at once. When you tick a task on the home screen widget, the tick now shows straight away. A quick second tap no longer undoes it, and the Undo line goes away after a few seconds.

## 1.1.3 (2026-10-26)

This release ships a new APK: the home screen widget now stays in place in launchers such as Nova Launcher. It installs over 1.1.1 and 1.1.2.

- Files open again on the phone. On Android, tapping Open on a file in Docs loaded for a long time and then failed. Files and their previews now open straight away.
- The home screen widget fits in more launchers. In some launchers, such as Nova Launcher, the widget's list ran over the to-buy and budget chips at the bottom. The list and its buttons now stay in place at any widget size. This needs the new Android app.
- Documents works like a file explorer. On a wide screen you get folders on the left, files in a table and a preview on the right. Drag files onto a folder to move them. On the phone, a tap shows a file's preview and details.
- Home stays in place as it opens on a wide screen. On a wide screen, Home no longer stacks its spaces on top of each other while it opens. A space that grows to fit its content now moves the ones under it at the same moment.
- No more endless "Syncing" banner. A change the server keeps refusing no longer leaves the web app stuck on "Syncing". After a few tries the app stops and tells you which change it could not save.

## 1.1.2 (2026-10-24)

This release ships a new APK: the phone now finds places near you with its location. It installs over 1.1.1.

- The Assistant can search the web. Ask what something costs or when a shop opens, and it searches the web and reads the page. It names the site for each price.
- The Assistant finds places near you. On the phone and in the browser it asks for your location once and only uses it while you ask. Otherwise it uses your home, or asks for your suburb once.
- Send photos to the Assistant. Attach a receipt, a bin calendar or a recipe page, and it files what it finds. Chat photos stay private and are deleted after 30 days.
- The Assistant knows which screen you have open, and it reaches more of the app: rewards cards, bins, home care, checklists, recipes, Home Setup, documents and your agenda.
- Pick which changes the Assistant makes. Each suggested change has its own tick, and you can confirm a week of changes on one card.
- Send feedback through the Assistant. It shows you the whole message and sends it only when you say yes.
- Smarter price checks in Shopper. Items close to your target price get a check every day. On Free, your first 10 items get a check every few days, and you can open any item to check it now.
- Keep a Scout search or a price watch from someone, for a present.
- Occasions: track birthdays and other days, keep gift ideas kept from the person they are for, and share a wishlist. Occasions show on the Calendar.
- Bin night shows which bins go out this week and whose turn it is, and Home reminds you the evening before.
- Plan the week's dinners in Recipes, with several dishes a night. Cook with step timers, cook mode and several recipes at once.
- Scanned recipes show how they match your Groceries, and staples such as salt and oil never go on the list.
- Home care in Home Setup reminds you when upkeep such as smoke alarm tests is due.
- Costs shows your latest payments, a To sort card for new shops, Worth a look tips and spending by category in colour. Move a cost to another category in two taps. The Budget bar on Home fills only with what you paid.
- Settings > Notifications lists every push Rooftap sends, with a switch for each.
- Fixes: follow-up questions to the Assistant work again, new Home Setup items save on every server, and Home no longer stops on a half-synced grocery.
- Self-hosting: a new install serves the web app on port 3737, not 3000. `scripts/self-host-init.sh` keeps an existing install on 3000. If you start the stack with `docker compose up` and your `.env` has no `APP_PORT` line, add `APP_PORT=3000` to keep the old port.

## 1.1.1 (2026-10-22)

This release ships a new APK. It is the first one signed with Rooftap's own key, and the first APK since 1.0.0. Everything listed under 1.1.0 is in it too, because 1.1.0 shipped without an APK.

- Uninstall the old Rooftap app once before you install this APK. Android refuses the update because the signing key changed. Your household data is on the server. You sign in again, and settings kept only on the phone (theme, haptics, tab order, widget) go back to their defaults. Later releases install over it as usual.
- The home screen widget scrolls. Swipe up and down on the Rooftap widget to see everything coming up.
- Home opens on a fresh install. On a new install, Home no longer shows "This screen didn't load" while your groceries are still syncing.
- Find a Home Setup item with Scout. Open the menu on a Home Setup item you still need and pick Find with Scout. Scout starts with the item name and your estimate as the budget.

## 1.1.0 (2026-10-21)

This release ships a new APK: the widget fixes are native.

- Assistant: an optional module (off by default) that answers questions about the household and proposes changes for you to approve, on web and mobile, with quick asks, named chats, a household thread and cost controls.
- Hold the + to ask the Assistant in a pop-up chat, and pick a closed quick ask back up with Continue. You get a notification when an answer arrives after you leave.
- The Assistant reaches recipes, checklists, Home Setup and the Shopper watchlist, and can check and control Home Assistant devices you expose to Assist. It asks before changing anything.
- Talk to the Assistant on Telegram: link it in the Assistant's settings to ask questions and approve changes from a chat.
- A household owner can save the household's own Gemini, OpenAI, Anthropic or OpenRouter key in Settings > AI keys, used with no limit. Without one, AI reads on the hosted service need Plus.
- Shopper: an optional module (off by default) that watches things you want to buy, keeps the cheapest price across sources with a price history and a deal rating, and turns "Plan to buy" into a to-do and a planned cost.
- Scout researches what to buy: describe what you need and it comes back with a short list of options and prices, and tells you when it's done.
- After an update, Rooftap shows what changed since you last looked. Settings keeps the full list.
- Confirm and delete prompts and toasts use Rooftap's own look instead of the system's.
- More opens with the spaces you used last, above a grid of every section.
- A to-do added on the phone starts due today, so it shows on Home straight away.
- Number fields open the keyboard again on mobile.
- The home-screen widget fills its whole box, including with a non-default display size, and taps hit the row you touch.
- Each task row on the widget has a tick circle that finishes the task. Tapping the rest of the row opens the task. A tick shows "Finished <task>  Undo" for ten minutes.
- Groceries has a compact header that collapses as you scroll, and while a shop is tracked a floating pill holds the running total and a finish sheet scans the receipt.
- Tapping a grocery price opens a small editor beside it, and a plain tap on a row no longer opens the edit sheet.
- Checklists add new items above the Completed band.
- Costs categories get distinct colours. Deleting a document removes it from the list at once.
- Connect Claude to Rooftap by signing in. MCP read tools give short answers by default and full rows on request.
- Apartment photos are private: only the uploader's households can open them, through short-lived links.
- Self-hosting: Tailscale Funnel and Cloudflare Tunnel profiles give the server HTTPS for the phone app and the PWA with no open ports and nothing to install on the phone.
- Self-hosted upgrades back up the database before applying new migrations, and a failed migration is rolled back instead of left half done. `scripts/restore-backup.sh` undoes an upgrade.
- The app hides features a self-hosted server is too old for, and Settings > Modules says what updating the server would add.
- Hold a tab to choose its slot in the tab bar. More lists every section.
- Recipes no longer crash on a cached recipe that has no name.

## 1.0.0 (2026-10-20)

- First public release, under the new name Rooftap, with the spectrum roof icon.
- Self-hosting with Docker Compose. See the README.
