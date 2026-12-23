// Settings that a shared part takes on one side only, each with its reason
// (twin-props.test.ts, HOUP-1082). This list only shrinks: closing a gap means
// deleting its line.
const gaps = (part: string, reason: string, web: string[], phone: string[]) =>
  Object.fromEntries([...web.map((p) => [`${part}.${p}: web only`, reason]), ...phone.map((p) => [`${part}.${p}: phone only`, reason])]);

export const TWIN_PROPS_BASELINE: Record<string, string> = {
  // The platform decides: a finger or a pointer, a page scroll or a native one, a link or a route.
  ...gaps("AddButton", "a web button can be a link", ["href"], []),
  ...gaps("BottomSheet", "the phone's keyboard and drag, the web's popup element", ["popupProps"], ["keyboardAware", "keyboardGrows", "onBackdropPress", "popFloat"]),
  ...gaps("Cheer", "the phone's page head moves the cheer as one of its parts", [], ["part", "onPress"]),
  ...gaps("EditableText", "an input's type and hover title on web, a spoken label on the phone", ["type", "triggerTitle"], ["accessibilityLabel"]),
  "EditableText.keyboardType: decimal | email | none | numeric | search | tel | text | url on web, not a choice on the phone": "the phone's keyboards are React Native's own list",
  ...gaps("IngredientNameInput", "the phone's keyboard", ["accessibilityLabel"], ["onSubmitEditing", "returnKeyType"]),
  ...gaps("LeadingTile", "Pop draws its lines without a mask on the phone, so a tile of another line says so; the web's class sets its border", [], ["line"]),
  ...gaps("NowCard", "a wide screen finishes with a button", ["finishAs"], []),
  ...gaps("NowCardFrame", "each side's own drag and layout", ["finishAs", "headProps", "hidden"], ["box", "fill", "headGesture", "strip"]),
  ...gaps("NowCardPager", "a wide screen's layout", ["finishAs", "fitActive"], ["gap"]),
  ...gaps("NowCardStack", "a wide screen's layout", ["finishAs", "look"], ["gap"]),
  ...gaps("PageHead", "the phone's head names the page; the web's wraps its buttons and takes a lede of its own as children", ["actionsAt"], ["actionsBeside", "lede", "tabs", "ticked"]),
  ...gaps("PeelLine", "each side runs its own drag", ["moves", "onBox"], ["forSide", "ink", "onHit", "state"]),
  ...gaps("PeelTray", "each side runs its own drag", [], ["corners", "ink", "reachPx", "state"]),
  ...gaps("PopShrinkBandChrome", "CSS holds these on web", [], ["dim", "fill", "radius"]),
  ...gaps("PopShrinkHeader", "the web's header reads its own scroller", ["graphite"], ["belowStatusPx", "onBarPress", "pageTopRef", "scrollY", "sectionId"]),
  ...gaps("PopShrinkPart", "the element to draw", ["as"], []),
  ...gaps("PopSkyChart", "the web scales the chart with CSS", ["scale"], ["drawHeight", "drawWidth", "height"]),
  ...gaps("PortalChip", "a view transition's name", ["morphName"], []),
  ...gaps("SectionGlow", "the phone's TabGround drifts the glow", ["driftX"], []),
  ...gaps("SwipeActions", "a hold on the phone; a right click or the row's menu on web", [], ["liftActs", "liftId", "longPressMs", "onHoldEnd", "onHoldStart", "onLongPress"]),
  ...gaps("TabGlide", "CSS turns the hue into its colour on web", ["hue"], ["color"]),
  ...gaps("PageGraffiti", "the web page picks its doodles before it draws", ["seed"], []),

  // One name, two parts: the web's is the whole sheet, the phone's holds its rows.
  ...gaps(
    "ItemFormSheet",
    "the web part is the whole sheet",
    ["canSubmit", "deleteConfirmMessage", "deleteConfirmTitle", "deleteLabel", "icon", "isOpen", "onClose", "onDelete", "onSubmit", "previewContent", "saving", "section", "submitLabel", "title"],
    []
  ),

  // The web has no such look yet, or draws it by hand.
  ...gaps("Card", "the web's Card has no edge light and no plain card", [], ["plain", "sectionId"]),
  ...gaps("DragNumberField", "the web's field always shows its arrows", [], ["hideIcon"]),
  ...gaps("EdgeLight", "CSS places the light on web", [], ["level", "top"]),
  ...gaps("FieldChip", "the web's chip takes its label and icon as children", [], ["icon", "label"]),
  "FieldChip.tone: field | ghost on web, field | ghost | good on the phone": "the web's Looks right is a Button",
  ...gaps("HeroLede", "on the phone Pop draws its three ticks over an All clear number", [], ["ticked"]),
  ...gaps("LeadingTile", "the phone's lead card glows under Graphite", [], ["glow"]),
  ...gaps("ListGroup", "on the phone a list of details opts out of its tiles' colour", [], ["plain"]),
  ...gaps("ListItemTitle", "the web's rows put their Just me mark in themselves", [], ["justMe"]),
  ...gaps("PersonChip", "the web's chips do not open a person", [], ["onPress"]),
  ...gaps("PulseTile", "the web draws Pop's Home chip as its own part, PopHomeChip", [], ["Icon", "chip", "onPress", "section", "selected", "sub", "valueEnd"]),
  ...gaps("SegmentedControl", "no web switch shows icons alone", [], ["iconOnly"]),
};
