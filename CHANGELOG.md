# Changelog

All notable changes to this project are documented here. The format is based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the project follows
[Semantic Versioning](https://semver.org/spec/v2.0.0.html).

_This is the Phase-2/3 continuation repo (duplicated with full history from
cabinet-layout-generator). v0.1.0 and v0.2.0 were first tagged in that predecessor repo and are
re-tagged here at the same commits so the whole story lives in one place._

## [Unreleased]

## [1.2.0] — 2027-01-02 — wire ducts and DIN rails

### Added — parts that don't sit on a DIN rail
- **A tick box at each part:** "Doesn't sit on a DIN rail", for a receptacle, a modem, a PoE switch. In the window of ✎, when you upload a part, and on the right. Ground bars have it already, by their category.
- **The rail of the row stops 10 mm before such a part**, and its end goes along when you move, add or delete one. An end that you put somewhere else yourself stays there.
- **In the middle of a row** the list says that the rail goes under the part. **Fit width** makes two rails of it, and the BOM counts both.
- **Needs `supabase/schema.sql` once more** (docs/PHASE2_SETUP.md). Until then the tick can't be saved on shared parts.

### Added — DIN rails
- **A rail under the parts of each row**, with its slots, as on a shop drawing. The parts hide it. On the screen, in PDF, PNG, SVG and DXF (layer `DIN_RAIL`), in the cabinet, and on the share link.
- **It comes by itself:** the first part of a row brings its rail, from duct to duct with 3 mm free at both ends, and the last one takes it away. It stops before a ground bar. Old layouts stay as they
  are until you press **Add them** (on the right, or in the BOM window).
- **Its length:** drag an end, type it on the right, or tick **Lengths** and click the number. An end stops 3 mm before a duct and 10 mm before a part. The lengths are in no file and not on the share link.
- **It moves with its row:** row height, Pack, Centre, Select row. An end at a duct stays at that duct when the duct moves, also with another plate size and with the button for fans.
- **Upright rails:** **+ DIN rail (vertical)**. Turned parts close up on it, one below the other, and their tags stand at the left.
- **In the BOM:** how many rails of 1 m to buy (35 × 7.5 mm, aluminum), cut like the ducts.
- The list of mistakes says when a part stands only partly on its rail, or when a rail and a duct are in each other's way.

### Changed
- **A set that is turned by 90° stands upright now**, one part below the other. Before, its parts lay in one long line, end to end.
- With Align on, a set that you drag goes to the middle of a rail, too.

### Added — wire ducts in the BOM
- **One line for each size of wire duct**, at the end of the panel, in all files: PDF, Excel, CSV, the BOM tab of the DXF, and on the share link. Old layouts have it at once.
- **How many to buy:** ducts are sold in 2 m. The app looks for the best way to cut, and no piece is made of two short ones. In each duct 20 mm stay free with two
  pieces and 50 mm with more, because the saw takes some and a cut can go wrong.
- **For checking, in the BOM window only:** how long each piece is, and which ones come out of the same duct.
- **Brand, model and other words** can be typed right there. The app offers them in your next project. If you typed the ducts by hand before, it says so.
- **Lengths** above the drawing: each duct shows its length. Click a number to change it. In no file and not on the share link.

### Fixed
- BOM window, with a cabinet in the layout: a click into the middle of the quantity of a typed line made it one less. It hit a tiny arrow.

## [1.1.1] — 2027-01-01 — safer, and what a test of real use found

### Fixed — what a test of real use found in 1.1.0
- **The depth check says "not checked" when it can't check.** If nobody knows where the plate is, the boxes are grey and the list says so. They were green. A part that is deeper than the cabinet itself is red, wherever the plate is.
- **A fan that reaches into a wire duct:** **Divide the duct and move it away** cuts the side duct at the row ducts beside the fan, and that piece stands 5 mm away from it. One Undo takes it back.
- **HMI "Another one"** kept the size of the one before without a word. Now it is "not confirmed" until you tick the box: a dashed outline, a star in the BOM, a line in the list.
- **Back closes the window on top** and no longer leaves the app.
- **New says when there is a project with this name already.** Enter goes to the search, or starts with the cabinet that is chosen.
- **A comma works as a decimal point:** 70,5 is 70.5. It became 705. 1,250 is still 1250.
- **After a refresh you are in the same tab**, Panel or Cabinet.
- The search for a cabinet knows "wall", "floor", "pole" and Thai digits.
- Larger buttons for a finger at the fans, the filters and the rows.
- **The text on a short wire duct is smaller, so that it stays on it.** On the screen and in every file.

### Security — a tidy-up after a check of the whole project (needs one re-run of `supabase/schema.sql`)
- **The DXF service asks who you are, and how big the file is, before it reads anything.** A drawing of a part with more than 20,000 lines and texts is refused, and a layout with more than 10,000 parts. One big
  drawing doesn't keep the others waiting any more.
- **Without a clear answer from the access list** the DXF service lets in who was on it in the last day, and nobody else.
- **The drawing of a part can hold lines and areas, nothing else.** Everything else in a layout file is left out. All files look as before.
- **The database says who saved a layout, and when.** Nobody can take over the layout or the folder of somebody else, and only admins put a cabinet into the list, as in the app.
- **The CSV of the parts list:** a text that starts with =, +, - or @ gets a ' in front, so that Excel doesn't take it for a formula.
- New versions of the libraries of the DXF service and of the web tools.

## [1.1.0] — 2027-01-01 — panel in cabinet

### Changed — two videos in the README
- A new intro that shows the cabinet, too, and a second video only about the panel in its cabinet. Its text there is shorter now: the user guide has all of it.

### Changed — the cabinet is there for everybody
Everything about cabinets was for admins only while it was built. Now the whole team has it.
- **Everybody can choose a cabinet** for a new or an old project, put parts on its doors and fans on its sides, use the options, the depth check and the spec lines, and get all of it in every file, in the BOM and
  behind a share link.
- **New asks for the name of the project and its cabinet.** "Start without a cabinet" is one click.
- **Only admins add, edit and delete cabinets**, because the list counts for everybody, like the shared parts.
- **A project without a cabinet is as before:** PDF, PNG, SVG and DXF start at once, and the BOM and share links are the same.
- **Without the server** nobody can choose another cabinet, because the list is there. A project that has one can still be changed.
- What the small dashed circles on the plate are stands beside the tabs now, no longer on the drawing.
- **The user guide has a part about the cabinet**, with a picture.

### Added — the parts list remembers what your team typed
- When a line of the cabinet has no words of its own, and somebody typed some for the same thing in one of the last saved projects, the BOM offers them: who makes the red lamps and which model, for example.
  **Fill them in** takes all of them, the lines are blue then so that you can check them, and one Undo takes them back. Nothing comes into the list by itself.

### Added — a share link can show the cabinet
- **"What do they see?"** When you make a link for a layout with a cabinet, choose **Panel only** or **Panel in cabinet**, with small pictures of both. **Change…** changes it later, and the link stays the same.
  Every link that is there already shows the panel, until somebody chooses otherwise. A new link after **Revoke** starts again.
- **The shared page has two tabs then, Cabinet and Panel.** The cabinet has the views that are printed, the parts on its doors, fans, filters and the spec lines. Zoom and move it like the panel. On a phone the views
  stand in rows. PDF has both pages, PNG gives two pictures, and the BOM has the cabinet.
- **"Panel only" means that nothing of the cabinet is sent,** also not hidden in the page.
- The window warns when lines of the BOM may be counted twice, before a client sees them.

### Changed — the share window, for everybody
- **Open it** shows the page as the others see it.
- It says when you have changes that are not saved: the link shows only what is saved.

### Changed — the tab Cabinet on a phone that is held sideways
- The spec lines stand beside the views there, so the cabinet is a lot larger.

### Added — the cabinet in the parts list
- **The BOM counts the cabinet and all that is on it,** in a group of its own above the panel: the cabinet, HMI, name plates, lamps, meters, selectors and buttons, fans, filters, parts of the library on
  the doors, and a handle, a master key lock, an LED lamp and a limit switch if you chose them. Lamps and buttons have one line for each colour.
- **What the maker has drawn counts, too,** if somebody wrote it down in the list of cabinets ("In the drawing already").
- **Type what the app can't know right in the list,** for example who makes the red lamps and which model they are. The project keeps it, and it stays with the red lamps when you add one more. An empty box
  gets the text of the app back. The app never guesses a brand: nobody typed it, so there is a dash.
- **Nothing is counted twice without a word.** When a line that you typed by hand before looks like one that the app counts now, the list shows both and asks: use your words, remove your line, or keep both.
  The Export window warns, too, before it makes a DXF.
- In CSV, Excel and PDF, and in the tab BOM of the DXF with the cabinet. "Panel only" and layouts without a cabinet have the same list as before.

### Changed — the steel of a cabinet
- The check window says now that the title block can be wrong, and to compare the number with the maker's catalog.

### Added — spec lines on the sheet with the cabinet
- **Up to ten lines of text at the bottom right of the sheet with the cabinet,** for example its colour, its size and its steel. In PDF, PNG and SVG, and as real text in the DXF. The sheet of the panel and
  "Panel only" are as before.
- In the tab Cabinet press **+ Add spec lines**, in the drawing or at the right side. There are ten boxes, five for each column, and one box is one line. The app writes the "- " in front. Enter goes to
  the next box, Escape brings the old text back, and several lines that you copied go into several boxes.
- **Add size** and **Add steel** write the numbers of this cabinet. When you choose another cabinet, these numbers change with it. Everything else stays as you typed it.
- **Save for …** keeps the lines for the whole team, for the next projects with a cabinet of this series. **Use saved … lines** puts them into the empty boxes, with the size and the steel of the cabinet
  that is there. Other projects don't change. Before other saved lines are replaced, the app shows them and asks.
- **A cabinet knows how thick its steel is.** The app reads it in the title block when you add a cabinet, and you can type it there, or later with ✎. As long as nobody knows it there is an X in the line, and
  the list at the right side says so.
- **The lines are never covered.** If there is no room for them, the views move, and only if that isn't enough they get the next smaller scale. A line that is too long is printed smaller.

### Changed — the meter on a door looks like a digital one
- A display with two rows of digits and four buttons below it, in place of a scale with a needle. On the screen, in PDF, PNG, SVG and DXF, also in projects that have a meter already.
- Its unit stands in the display. A new one starts without a unit, because a power meter shows many.
- A new one gets the tag DPM01 (digital power meter), the next one DPM02. Meters that are there keep theirs.
- In the depth check a meter starts with 62 mm behind the door (an estimate after a usual power meter of 96 × 96 mm), no longer with 100.

### Added — is there room between the doors and the plate? (needs one re-run of `supabase/schema.sql`)
- **A part of the library has a depth:** how far it stands out from the plate, with its rail. Type it when you upload a part, or later with ✎. Empty means: nobody knows it yet.
- **In the tab Cabinet the side views show every part as a simple box:** parts and wire ducts on the plate, parts on the doors, fans and filters. Green
  = 30 mm or more between two things that face each other. Yellow = less, with a notice in the list. Red = they overlap, and that is a mistake. The number in the drawing says how many mm are free.
- **Side by side counts as free.** Two parts only meet when one is in front of the other. A fan or a filter only has to keep off what is beside it.
- **The app finds the plate and the second door** in the side view that the maker drew. Where the drawing doesn't show the plate, type it once for the cabinet (Cabinets…, ✎) or for the project.
- **Never a silent guess.** A part without a depth isn't checked, and the right side names it: one click, and you can type it. Lamps, buttons, selectors, meters, fans and filters start with the
  usual depth. It is dashed and called an estimate until somebody types the right one.
- The colours change while you drag a part on a door. The boxes can be switched off, and they are never printed: PDF, PNG, SVG and DXF are as before.

### Added — fans and filters on the sides of the cabinet
In the tab Cabinet. They are on the screen, on the first sheet of PDF, PNG and SVG, and in the DXF.
- **None, one or two of each.** Choose how many at the right side, or click or drag **Fan** and **Filter** from the left side. Each one has its side, its size and its height.
- **4 inch (150 × 150 mm) or 6 inch (255 × 255 mm).** A size for which the cabinet isn't deep enough is grey. If the app finds too little room in the drawing, it only warns.
- **They know where they belong.** The first fan goes to the top of the right side, the first filter to the bottom of the left side, a second one to the other side, and always to the
  middle of the side. The app finds in the lines of the maker where the side begins behind the door.
- **The mouse moves them up and down** in steps of 5 mm, and they stop at the roof and at the base. Or type the height, or use the arrow keys.
- **Not on top of each other.** One that you put on a side goes below what is in its way. What you type stays as you typed it, and the list on the right side says what lies on
  something else or beyond the side.
- **The sheet shows every side that has one**, called SIDE VIEW, LEFT or SIDE VIEW, RIGHT. The side that the maker didn't draw is the mirror image. Above each one stands what it is, for
  example FAN 6 in. Without fans and filters the sheet is as before.
- **In the DXF** they have their own layer, `SIDE_PARTS`.
- On another cabinet they stay at their share of the height, so a filter at the bottom stays at the bottom.
- When the maker has drawn a fan or a filter already (it is in the list of the cabinet), the right side says so.

### Added — parts on the doors of the cabinet
In the tab Cabinet, at the left side. They are on the screen, on the first sheet of PDF, PNG and SVG, and in the DXF.
- **HMI.** Choose brand and model, and the app knows the size: 41 panels of Samkoon, Siemens, Mitsubishi and IDEC, out of the makers' documents. For another one you
  type the size. The app also says how large the hole and how deep the panel is. Check the data sheet before you cut.
- **Name plate** with up to three lines (it begins with the name of the project), **pilot lamp, push button, selector switch** of 22 mm, and **meter** of 96 × 96 mm.
- **Your own parts:** any part of the library, a part from a DXF that you upload there, or a custom part. They can also go into the cabinet beside the panel.
- **Lamps and push buttons can have a colour**, so that the parts list can keep them apart later. The drawing has no colours.
- **Click to add, or drag it to its place.** Lamps and buttons go beside each other, and nothing new goes onto the handle or a lock. A part that you drag goes to the line of others, to the same distance, or to the
  middle of the door ("Align" in the top bar switches that off).
- **A second door behind a glass:** parts on it are seen in the front view, too. Holes that the maker drew are found: an HMI, a meter or a lamp goes right into its hole.
- **Letters for the sheet:** under a part stands its text, or its tag as long as it has none, about 2 mm high on A3 at every scale. In a row all are as large.
- **Select row, Centre on the door, Copy beside** (with the next tag), arrow keys (Shift = 10 mm), Ctrl+A, Delete. Everything is one Undo step.
- **Nothing gets lost.** On another cabinet the parts stay as far from the middle of the door. If that one has no second door, the list says so and they stay in the
  project. "Remove" for the cabinet asks first when something is on its doors.
- **The list on the right side** says what lies on something else, what stands out of the door, which tag is used twice, and which letters are too small to read. What lies on something else
  has a red frame, also while it is chosen.
- A part of the library that is used on a door can't be deleted from the library, and its DXF is in the bundle.

### Changed — the options of a cabinet stand beside its drawing
- **The window "Options of …" is gone.** Side of the lock, handle, master key lock, limit switch and lamp are at the right side of the tab Cabinet now. You see each
  choice in the large drawing at once, and each is one Undo step. **Options…** at the right side of the panel leads there.
- What this cabinet can't have is still grey, with the reason. What the project wants and can't get is red.
- **Fixed:** when the server didn't answer at first, the right side of the tab didn't get the drawing that came later.

### Changed — the DXF of the panel
Export DXF, for everybody. The drawing itself is as before.
- **No empty tab any more.** The file has A3 SHEET and BOM. "Layout1", which had nothing in it, is gone.
- **No thin frame around the drawing on paper.** It was the edge of the window in the tab A3 SHEET, and some CAD programs printed it.
- **Thai letters are in Tahoma.** Arial has none, so some programs showed boxes. All other texts stay in Arial.
- **When the file opens, you see all of the drawing.**

### Added — the cabinet on the screen
The seventh step.
- **Two tabs above the drawing: Panel and Cabinet.** A layout opens with its panel, as before. The tab Cabinet shows the cabinet with your panel in it: Front,
  Inner if it has a second door, Plate, and both sides, with height, width and depth. Without a cabinet it has a button to choose one.
- **Show** one view alone, large: Front, Inner, Plate or Sides.
- **It is the drawing of the sheet**, with the options of the project. The side that isn't on the sheet is pale and says "Not printed".
- **Each tab keeps its own zoom.** The buttons in the top bar, the wheel, the mouse and two fingers work as on the panel. In a narrow window, on a phone for
  example, the views stand in two rows.
- **The mouse moves the handle and the master key lock up and down**, in steps of 5 mm, with the height beside it. At their usual place, half height or below the
  handle, they hold by themselves. One Undo takes it back.
- **The panel can't be changed there.** No key touches it, and "Edit in the Panel tab" leads back. Undo, Redo, Save and all files work in both tabs.
- **The right side** says how large the panel is, and which size the cabinet is made for if that is another one. It also says what the project wants and this
  cabinet can't have.

### Added — the panel in its cabinet, as DXF
The sixth step.
- **Export DXF of a project with a cabinet asks first: "Panel only" or "Panel in cabinet"**, in the same window as PDF, PNG and SVG. "Panel only" gives the
  same file as before, at 1:1 or 1:100. Projects without a cabinet give their file at once.
- **"Panel in cabinet" is one file in real size.** The views of the cabinet stand left of the panel, on the same ground, with their titles and sizes, and with
  the options of the project.
- **Three tabs: CABINET, PANEL and BOM.** The first two are the sheets of the PDF on A3: the same scales, and everything in the same place.
- **Each view is a block**, so you can move it as a whole. The panel in the cabinet is one block, too: a program that counts blocks finds every part once.
- **They are real CAD lines:** circles are circles, and nothing of the cabinet is hidden behind the panel. Only a lamp and a limit switch cover what is
  behind them.
- **Layers of their own:** `CABINET` for its lines, `NUTS` for the nuts. All lines of this file are thin on paper, as in the PDF.
- **Thai names are in Tahoma** in this file, because Arial has no Thai letters.
- **When the file opens, you see all of it.** The frames of the windows in the tabs are not printed.

### Added — options for the cabinet of a project
Where people choose them: see "Changed" above.
- **Side of the lock:** left or right. The hinges are on the other side then: Front, Inner and Plate as in a mirror. Your panel stays as it is.
- **One handle in place of the round locks**, at half height of the door or at the height that you type. A second door keeps its own locks.
- **A master key lock** below the handle, above it, or at the height that you type. When the door is open, only its tab on the cabinet is there.
- **A limit switch**, at the top on the side of the lock, and **an LED lamp**, at the top in the middle. The width of the cabinet decides which one: LED T8 of
  600 mm from 630 mm on, LED T5 of 300 mm below.
- **You see them on the page with the cabinet**, in every file. "Panel only" is as before. The project keeps the options, and its layout file too.
- **They are symbols.** No size of them is printed.
- What a cabinet can't have is grey, and the app says why: a second handle, for example, or another side when a warning light stands beside it.

### Added — the size of the plate on every drawing
- **The height and the width of the plate stand beside it**, the height at the left and the width below, in the look of the row heights. They are on the
  screen, on shared pages, and in PDF, PNG, SVG and DXF.
- **The drawing on a PDF or PNG is 2 to 4 % smaller now**, because the two numbers need room. Nothing on the plate moved, and the part tags are as large as
  before.
- **No sheet with an exact scale gets a smaller one for them.** Those are the A3 sheet in the DXF, and the two sheets of "Panel in cabinet".
- **At 1:2 the row heights are not huge any more.** What stands beside the plate is as large on the paper as at 1:5.
- The line DASHED = SIZE NOT CONFIRMED is below the width of the plate.
- **On a shared page the zoom buttons don't lie on the drawing any more**, which hid the width on a phone.

### Added — the panel in its cabinet, as PDF, PNG and SVG
The fifth step. DXF is the sixth one, see above.
- **PDF, PNG and SVG of a project with a cabinet ask first: "Panel only" or "Panel in cabinet"**, with a small picture of every page, the file type, the
  paper and the scales. Your last choice stays. Projects without a cabinet give their file at once, as before.
- **"Panel in cabinet" is two sheets.** The first one shows the cabinet: Front, Inner if it has a second door, Plate with your panel, and Side, with
  width, height and depth. The second one shows the panel alone, large, with tags and row heights. That is one PDF with two pages, two pictures, or two
  drawings without a frame.
- **Both have an exact scale** (1:2, 1:5, 1:8, 1:10, 1:15 or 1:20), and the SCALE cell says which. The app takes the largest one that fits. So you can
  measure on the paper, if it is printed in actual size.
- **The nuts behind the panel are on both sheets**, thin and grey with short dashes. REMARK names the cabinet. An empty SHEET becomes 1 OF 2 and 2 OF 2,
  and what you typed there stays.
- **"Panel only" gives the same files as before.** So do the parts list and share links.
- **The views have the same names everywhere: Front, Inner, Plate, Side.** In the windows of the cabinets, "Second door" is Inner now, and "Inside" is Plate.

### Added — a cabinet for each project
The fourth step. PDF, PNG, SVG, DXF and the parts list are as before: the panel drawn in its cabinet comes next.
- **New asks for a name and a cabinet.** The panel starts in the size that this cabinet is made for, with a wire duct on each side. "Start without
  a cabinet" is there too.
- **Choose, change or remove the cabinet of a project** at the top of the right side, when nothing is selected. The panel keeps its size, or gets the
  one of the cabinet. Nothing on it moves, and one Undo takes all of it back.
- **The nuts that hold the panel are on the drawing**, as small dashed circles, so that nothing gets in their way. Everybody who opens the project sees
  them. They are not in the exports.
- **A panel that is bigger than the one of its cabinet** is in the list of checks. It is not blocked.

### Fixed — one panel with two sizes in the list of cabinets
- For a cabinet whose drawing came out of a PDF, the text below the picture said 700.1 × 1499.7 and the list 700 × 1500. Both have whole mm now, as the
  panel of a new project does.

### Changed — a new project starts with a panel of 700 × 1500 mm
It was 800 × 1500. For everybody. Saved projects stay as they are.

### Added — the list of cabinets, for admins
The third step: **Cabinets…** in the top bar.
- **Add cabinets from the DXF drawings of the maker**, many files at once. The app shows what it found in each drawing: the views, the
  panel, the nuts and all sizes. A person looks at every cabinet before it is saved.
- **What the app doesn't find is marked by hand:** draw a box round a view, click the panel, a nut, the edge of the cabinet, or a line that
  doesn't belong to it. With undo. "There is none in this file" is an answer too.
- **Every size can be typed.** One is enough when the file doesn't say how big the cabinet is. The list shows round sizes, the drawing keeps the
  exact ones.
- **The list** has a picture of each cabinet, can be narrowed to floor, wall or pole, and searched by name or any size.
- **Editing and deleting never change a layout.** An edited cabinet takes the place of the old one in the list, and layouts that use the old
  one keep it.
- **Layouts, exports and share links are as before.**
- **In the top bar nothing lies on top of something else any more.** With a long project name, a mistake and unsaved changes that could happen
  at about 1100 px. Now the project name gets shorter first.

### Added — a cabinet drawing can be read
Nothing on the screen yet. This is the second step: the app finds a cabinet in the DXF drawing of its maker.
- **It finds the views** (front, second door, inside, left, right side), **the cabinet itself** without its roof, **the panel** and **the nuts**
  that hold it. By the titles in English or Thai, or by their place when there are none.
- **It only proposes.** A person will check every size before a cabinet goes into the list. What isn't found stays empty instead of being
  guessed, and what could not be read is counted.
- **The real size comes from the dimensions in the drawing**, also when it is drawn smaller, and the number that the maker wrote counts, not the
  length of the line. When the file doesn't say how big it is, the app knows that it doesn't know.
- **The drawing isn't kept** on the DXF service, and the maker's logo stays out of the pictures.
- **Uploading parts and every export are as before.**

### Added — room for the cabinet around a panel (needs one re-run of `supabase/schema.sql`)
Nothing on the screen yet. This is the first step: a layout can have a cabinet, and it is safe in every place where a layout is kept.
- **Layouts and drawings are as before.** PDF, PNG, SVG, DXF and the parts list are the same with and without a cabinet.
- **A cabinet never changes under a layout.** Editing one adds a new one and hides the old one, so old layouts keep theirs.
- **A layout file (⬇) and the Bundle bring the pictures of the cabinet along.** The database keeps them once for all layouts.
- **A share link leaves the cabinet out**, already on the server, until somebody chooses to show it.
- **The nightly backup has the cabinets too.** The pictures are saved once, each in a file of its own.

### Added — a logo
- **The app has a logo:** in the browser tab, the top bar, on the sign-in page, in the bottom line of a shared page, in the user guide
  and the README, and on the home screen of a phone. It is one file, `web/public/favicon.svg`. The drawings (PDF, PNG, SVG, DXF)
  stay without it: the title block is for your company.
- **A link sent in LINE or Teams comes with a picture.** It is the same for every link and never shows a project.
- **The README starts with an intro video** of 30 seconds. It lives on GitHub as an attachment, not in the repo.
- **The top line of the user guide fits on a phone.**
- On a phone on its side the sign-in card can be scrolled when it is higher than the screen.

### Fixed — lists with more than 1,000 rows, and the nightly backup
- **The nightly backup has every row.** The server gives at most 1,000 rows in one answer and doesn't say that there are more, so
  a longer table would have been cut off, with a green "success". Nothing is missing so far (6 layouts in December 2026).
- **A short network problem no longer costs the backup of a night.** It tries again for two minutes. On 23 December one
  "could not resolve host" was enough.
- **The layouts and folders under Open… and the shared parts** are complete too when there are more than 1,000 of them.
- **The keep-alive asks Supabase five times a day** instead of once in three days, and says what to do when nobody answers. The
  project could not be reached from 7 to 13 December, most likely because Supabase had paused it.
- With each push, the script of the backup runs on a test server with 1,200 layouts and 2,500 log entries, and what it would store
  is compared with the tables.

### Fixed — the access list (needs one re-run of `supabase/schema.sql`)
- **Taking an email off the access list locks that person out at once**, also from their own layouts. Who had been in once stayed in
  for good. What they made stays, and with the email back on the list everything is as it was. The DXF service asks the list too.
- **The app says so:** "This email isn't on the access list any more", and unsaved work is offered again when they are back. It
  would have said "Somebody deleted this layout".
- **At its end `schema.sql` shows who can get in.** An admin who isn't on the list is put on it once, so nobody loses the only admin.
- **Somebody who signed in before their email was on the access list gets in now**, as soon as it is added. They stayed locked
  out for good: access was given only at the very first sign-in. The page has a button "Check again", so nobody has to sign in twice.
- **Of your own profile you can change the display name, nothing else.** The rule in the database now says so too.
- A new Supabase project gives the app no rights on its tables any more. `schema.sql` gives them itself.
- **Every access rule is tried on a real, empty Postgres** with each push, as a colleague, an admin, a stranger and a visitor.
- To do once: [docs/PHASE2_SETUP.md](docs/PHASE2_SETUP.md), "Access list".

### Fixed — texts you could not read, and the browser tab
- **All quiet texts are dark enough now:** "saved by …", hints, dates, "— empty —", the small ✎ and ✕ beside the parts. The
  lightest had a contrast of 1.9 : 1, now none is below 4.5 : 1. "Sign out" was white on light grey (1.1 : 1).
- **The browser tab shows the name of the layout and has its own icon.** It was called "web". With several layouts open
  you see which tab is which.

### Fixed — smaller windows, tablet and phone
- **The top bar has two rows and always the same height.** It had three rows on a laptop, and every message made it higher, so
  the drawing jumped. Buttons that have no room are in a menu: File, Export, More.
- **All of the plate is in sight when a layout opens**, and stays so when the window or the plate gets another size, until
  you zoom or move the view yourself. The end of a tall plate was below the screen until you pressed Fit.
- **The editor works on a phone and a tablet.** On a phone there was no drawing at all, and "Open…" could not be pressed. Below the
  drawing there are three buttons now: Parts, Drawing, Details.
- **Fingers do what you expect.** A tap selects a part and shows its tag, a drag moves the view, two fingers zoom. Only
  what is selected already can be dragged, so no part moves by accident. Before, a drag on an empty place made the whole
  drawing disappear until you pressed Fit.
- **Fields and the buttons in the windows are big enough for a finger**, and an iPhone doesn't zoom the page any more when you
  tap a field.
- **The page behind a share link on a phone:** PDF, PNG and BOM PDF are big enough for a finger, and a long name is shown in
  full. It ended with "…".

### Fixed — the drawing in the editor
- **Parts look like on paper, black lines on white.** In the editor they were black boxes with white lines, in every export
  white ones. Sets show the drawings of their parts too; they were empty boxes. A part that is red or orange because of a
  warning keeps its drawing.
- **The editor is quick with real part drawings.** With the drawing of a real PLC (2,000 lines) every change stopped it for two
  seconds, and a layout with 500 such parts could not be opened. Both take a moment now.
- **What belongs to a part goes with it while you drag:** its tag, its label, its label plate, the pieces of a set, the text of
  a duct. They stayed where they were until you let go.
- **Point at a part to see its tag and its name**, in a set those of the one terminal under the mouse. With the whole plate on
  the screen, tags are too small to read. Letters smaller than 4 pixels are left out and come back when you zoom in.

### Fixed — letters, masks and colours inside part drawings
- **Letters inside an uploaded part are on the paper now.** In the PDF, the PNG and the SVG, letters in the usual CAD colour
  (7, white on the screen) were white on white paper, so nobody saw them, and a mask (WIPEOUT) became a black box. In parts
  that are uploaded from now on, such letters are black. In parts that are in the library already they have a thin
  outline; upload the DXF again if you want them full black.
- **In the DXF, nothing inside a part is lost any more without a word:** masks, double lines (MLINE), leaders and tables come along.
  Lines with an RGB colour are black now like everything else; they printed in colour.
- The upload window shows the part as it will be drawn, black on white.

### Fixed — uploading parts
- **A part that is drawn in inches (or cm, or m) can be used now.** The window shows the size for each unit, you choose the
  right one, and the part is kept in real mm. Before, the only choice was "1.42 × 3.54 mm" or Cancel. Nothing is converted
  by itself: many files say inches and are drawn in mm.
- **Drop or choose several DXF files at once, anywhere in the window.** They come one after the other ("2 of 5"), and category, manufacturer and
  the tick for the shared library stay as they were for the one before. Before, only the first file was taken, without a
  word, and one that was dropped on the drawing did nothing. A file that can't be used is named, with the reason, and the
  others go on.
- **The buttons of every window are always in sight.** On a laptop the upload window and the BOM were longer than the
  screen, and you had to scroll to find "Add" or "Close".
- In the DXF, lines inside a block of an uploaded part are black now like everything else. They kept their own colours.

### Fixed — long names in the title block
- **A long name no longer runs over the lines of the title block**, in the PDF, the PNG, the BOM sheets and the DXF. Client,
  designer and the name of the layout go on two lines when they are long (the name only while "Title line 2" is empty).
  What is still too long gets smaller letters until it fits. Nothing is ever cut off. Names that fitted before look the same.
- **Validation tells you when such letters get smaller than 0.8 mm** and which field it is, so that you can shorten it.

### Fixed — messages
- **Messages say in plain words what happened and what to do.** "Save failed: TypeError: Failed to fetch" is now "Not saved.
  The server didn't answer. Check your internet connection and try again." The same for a sign-in that has run out, the
  DXF service, files that are no layout, folders and copies. Words that only the admin needs come last.
- **A message is never cut off any more.** It stands right under the top bar, in full, until you close it. The BOM window
  shows its own. The share page says when a PDF or PNG could not be made; it said nothing.
- **"✓ PDF downloaded" also appears while something is unsaved**, and goes away with your next change. "✓ DXF (waking
  service)" stayed after the file was finished.
- **A wrong file is refused with the reason:** a DWG with the ending .dxf, nothing in the model space, a file that isn't a
  DXF. The text had a folder path of the server in it. Such a file isn't stored on the server any more.
- **When the drawing of a part is gone on the server, the message names the part.** It gave the number of a file. When the
  store only doesn't answer, the app no longer says that parts are missing.
- "Its 1 layout are kept" is "Its layout is kept".

### Fixed — windows and the keyboard
- **"Open…" has a search.** It finds names, folders and people, also without the dash: "rtu07" finds "RTU-07". The cursor is
  in it already, and Enter opens the layout when only one is left. With 300 layouts the list was 22 screens long.
- **Escape closes every window**, also "Open…". In a field with something typed it takes that back first.
- **Tab stays in the open window.** It went to the buttons behind it. When a window closes, the cursor is back where it was.
- Every field, list and button has a name that a screen reader can say.
- **The welcome window says so when your name could not be saved**, and lets you go on without it. It just stayed open.

### Fixed — saving, keys, refresh
- **Ctrl+S saves the layout.** It opened the browser's "Save page" window. It also takes what you are typing in a field
  at that moment. Without a change it stores nothing, so the history doesn't fill up. Without the cloud it makes the file.
- **The keys work after a click on "Align"** or in a list. Delete, the arrows and Ctrl+Z did nothing until you clicked the
  drawing. In a list the arrow keys still belong to the list.
- **"Sign out" asks when something is unsaved.** Your work stays on this computer, and only you get it back.
- **When a colleague deleted the layout you have open, Save says so** and asks before it makes a new one. It did that
  without a word, and the new one was not in the folder that the app showed.
- **A refresh brings the open layout back.** It started with an empty plate. A new tab still starts empty.

### Fixed — adding and moving parts
- **New parts don't land on each other any more.** Every part from the list went to the same place at the top left. Now
  it goes to the next free place: behind the selected part, or behind the last one of its kind, on the same rail line.
  The same for custom parts and sets. When the plate is full, the app says so.
- **"Gap before" works.** It shows the real distance to what stands on the left. A new number moves this part and
  everything right of it in that row, at once. Other rows stay. Before, the number did nothing until you pressed Pack.
- Pack keeps a typed gap of the first part in a row too.

### Changed — another plate size
- After a new width or height the app asks: **"Should the wire ducts follow?"** The ducts at the edge then move with it,
  and the ones between them get longer or shorter. Parts stay. "Only the plate" does what it did before.

### Fixed — typing in a field
- **A number field can be emptied.** Deleting the 70 in "X (mm)" and typing 150 gave 7150, and a minus was ignored.
  Every number and text now counts when you press Enter or leave the field; Esc puts the old one back. The same for
  the name of the layout, the lists in the BOM window, the count of a set and the rail line.
- **One field is one Undo step.** Undo went back letter by letter, and after 100 letters the older steps were gone.
  Holding an arrow key is one step too, on the drawing and in a number field.
- **A number that can't be is refused with a reason:** "This must be more than 0. It stays 800." It used to be ignored
  without a word, and a count of 2.5 became 2.
- Typing in the X or Y of a stopper moves its label plate too, like dragging does.
- Half a word in a field is kept in the safety copy when the tab closes.
- With 500 parts every letter took about half a second. Typing doesn't redraw the plate any more.

### Fixed — Undo belongs to the layout you have open
- **Undo no longer goes back past "Open" or "New".** It used to bring back the layout that was open before,
  and Save then wrote that one over the layout you had just opened, without a question.
- **Undo now covers the layout's own parts too:** the size and name of a custom part, stopper labels, a
  part deleted from the Library. Before, changing a custom part and pressing Undo took back the step
  before it, which could be the whole drawing.
- An uploaded DXF part stays in the Library when you press Undo.
- "● unsaved" goes away again when you undo a new custom part.

### Fixed — open windows
- **Keys no longer change the drawing behind an open window.** Ctrl+A and Delete with the Open window on
  the screen deleted every part on the plate; in the BOM window Delete removed the selected part.
- **History (⟲) opens in front of the Open window.** It opened behind it, so the button seemed to do nothing.
- A long window scrolls on a small screen, so its title and its buttons stay reachable.

### Fixed — typing a row height
- **The new height counts when you press Enter or leave the field**, not on every letter. Typing 250 used
  to pass through 2 and 25; for a moment the row was 2 mm high and its parts were pushed into the row
  below, and stayed there. Arrow keys still count at once, Esc puts the old number back.
- **Correcting a height is safe:** 20 by mistake and then 200 gives the same drawing as 200 at once.
- **Clicking the dimension on the drawing works again.** The box used to close in the moment it opened.
- When "Borrow from next" can't give that much, the app says how high the row can be.

### Fixed — doing something else while a layout is being saved
- **The screen says "Saving", and New, Open… and ⬆ wait until it is finished.** New during a slow save used
  to connect the new, empty layout to the layout that was being saved, and the next Save overwrote it.
- Changes you make during a save stay "● unsaved" and keep their safety copy.
- If you change the open layout while another one is loading, the app asks before it replaces yours.
- A new layout no longer says "saved by …" from the layout before it.

### Fixed — the safety copy (draft) of unsaved work
- **After a refresh or a crash, Save notices again that a colleague saved in the meantime.** The restored
  draft had forgotten which version it started from, so Save overwrote the colleague's work without asking.
- **Every tab keeps its own copy.** Opening a layout in a second tab used to delete the copy of the first
  one. After a crash each tab's work is offered, and a tab that is still open is not.
- A change made just before a refresh, a closed tab or a sign-out is in the copy too.
- The copy is offered only to the person who made it.
- If the server doesn't answer while the app checks the saved version, Save says so. It used to store the
  layout a second time under the same name.

### Fixed — opening a layout before the shared parts are there
- If the list of shared parts didn't load, **every layout was "rejected"** because its parts were "not in
  library", and the Library looked empty without a word. Now the Library says that the list didn't load,
  keeps trying by itself (**Try now** does it at once), and Open waits for it.
- **A part that a colleague shared while your page was open** no longer blocks the layouts that use it: Open
  asks the server again. You had to refresh before.
- A layout file that brings all its parts opens without the list.
- The Open and History windows tell you themselves why something didn't work. The message used to be
  behind them.

### Fixed — a layout with a mistake always opens, and shows it in red
- **Save took layouts that Open refused later** ("Layout rejected: …"): a wire duct or a part with size 0,
  or a part that is no longer in the Library. Now every layout opens. What can't be drawn has a **red box**
  in its place that says why, on screen and in the PDF, PNG, SVG and DXF (layer `MISTAKE`, red).
- **"⚠ 2 mistakes" in the top bar** leads to the list. A click on a line selects the thing it is about, and
  the lines name it by its tag or place instead of an internal number.
- **A missing part can be replaced:** choose another part once, and every place that used it gets it.
- **The parts list counts missing parts**, in red at the top. They used to be left out without a word. The
  read-only share page says that its drawing is not complete.
- **"Add set" waits until you choose a part.** The list showed the first part of the Library, but the button
  added one that doesn't exist, and nothing appeared.
- **A part that is still on the plate can't be deleted from the Library.** The app says where it is.
- Sizes of 0 are refused where you type them, a duct can't be dragged to nothing, and an uploaded DXF without
  a width or a height is refused with its size.

### Fixed — a shared part can't be deleted while a saved layout uses it
- **Deleting a shared part broke every layout with it, for everybody.** The app only said that this "would"
  happen. Now it looks into all saved layouts first. If one still uses the part, the part stays, and the app
  names those layouts.
- An unused part can still be deleted by an admin. The question says that older versions in History may use it.
- If the check or the delete gets no answer, or the server says no, the part stays in the list and the app
  says so. It used to disappear from the screen until the next refresh.
- **Undo after deleting a part** brings back a drawing that is complete: that layout keeps its own copy.

### Fixed — "no answer" from the server looked like "there is nothing"
- **Without internet the app said "This email isn't on the access list"** and closed the open layout. Now the
  layout stays open. At the start the app says that the server doesn't answer and keeps trying, and you can
  **work without the server**: open and download layout files, make PDFs. Saved layouts and shared parts
  come back by themselves.
- **Open… said "No saved layouts yet"** when the list didn't load, and for a moment on every slow connection.
  If only the folders are missing, you now get all layouts in one list. Those inside a folder used to be left out.
- **History** says when it didn't load. It used to say "No saved versions yet".
- **Share never replaces a link that exists.** After one failed answer it offered "Create link", and that
  killed the link your client already had. If creating or revoking a link fails, the app says so.
- **The share page told your client that the link "was revoked"** when only the internet was away. Now it says
  that the drawing didn't load, and tries again.
- **Sign out** without internet says that you are still signed in. It used to show the sign-in page, but after a
  refresh you were in again.

### Fixed — changes that were never stored
- **Shared parts: only admins can change them, and now you see that.** For everybody else Manufacturer, Model,
  Description and Rail offset are locked, on the right and in the ✎ window, and the app says why. You could
  type there and Save said "✓ Saved", but after a refresh the old text was back.
- **"Rail offset" on the right is stored for shared parts too.** It was never stored, not even for an admin.
- An admin's change to a shared part counts when you press Enter or leave the field, for everyone. If the
  server refuses it, the old text comes back and the app says so.
- **✕ next to a layout or folder of a colleague** says who can delete it: the person who made it, or an admin.
  It used to do nothing, without a word, while the activity log said "deleted".
- Renaming a folder or moving a layout says so when it didn't work, for example because a colleague deleted
  the folder.
- A layout file with an old copy of a shared part shows the shared part as it is now. Save never stored that copy.

### Fixed — "No issues" although something was wrong
The Validation list now also warns when
- a **set or a wire duct** sticks out of the plate, for example after the plate was made smaller. Only single
  parts were checked.
- a part or a set **touches a duct**, or a **set** is too close to one. Both are orange on the plate.
- a **tag is used twice**, for example two strips B101-B112. The line says where they are. Names (PE, SPD) and
  terminal numbers alone (1-16) may repeat.

A set has the field **First tag** on the right, so you can change its tags without adding it again.

### Fixed — the parts list in Excel
- **The BOM window has a button "Excel"** that gives a real Excel file (.xlsx). Everything arrives as you typed
  it. In a CSV Excel guesses: the tags `1-12` became 01-Dec, the model `00123` became 123.
- **CSV** stays for other programs. Thai text in it is readable in Excel now.
- PNG and SVG also work when a text contains an invisible character, as a paste from Word can bring. PNG said
  "Failed to rasterise SVG".

### Fixed — messages that were no longer true
- **⬇ no longer removes "● unsaved":** a file on your computer is not a save for the team, so New and Open…
  still ask. (Without a cloud ⬇ is the save, as before.)
- **After New the top bar is empty again.** It still said "✓ Opened", or showed the problem of the layout before.
- When a colleague saved first, the question said that their changes are lost if you save. They are not: their
  version stays in the history of the layout (⟲), and now the question says so.

### Changed — PDF and PNG say NOT TO SCALE
- The drawing is as big on the paper as before, but that is no standard scale. The sheet said 1:6 where it was
  1:6.16, so a part of 100 mm measured 97 mm. **To measure, use the DXF:** its A3 sheet has an exact scale.

### Changed — part tags on PDF and PNG can be read
- **Tags are about 0.8 mm high on paper**, on A3 and on A4. Before they were 0.4 mm, and 0.2 mm on terminals.
  As on the as-built sheets they are flat where the part is wide enough, and upright on a narrow part.
- **A terminal strip shows its first and its last number**, at its two ends. The parts list still has all of them.
  Three terminals or fewer show every tag (L1, L2, L3).
- Only paper is different. The editor, the shared page, the SVG and the DXF show the tags as before.

### Fixed — turned parts face the same way in the DXF as on screen
- A part or set turned **90° or 270°** came out **upside down in the DXF**. Its size and position were
  right, so nothing looked wrong at a glance; the screen, PDF, PNG and SVG were always correct. 0° and
  180° were never affected. **Re-export any DXF that contains a part turned 90° or 270°.**
- **Vertical text reads bottom-to-top everywhere now** (side ducts, stopper label plates) — on screen
  and in PDF/PNG/SVG it ran top-to-bottom. The DXF already had it the right way round, matching the
  as-built drawings, so DXF text is unchanged (only labels on a *turned* stopper move, with the part).
- The service's `/health` page now also shows which commit is live, so a deploy can be checked.

### Fixed — text prints in the same place on screen, in the PDF and in the DXF
- **PDF:** centred text sat half a letter too high — "WIRE DUCT" was up to 13 mm (cabinet size) above the
  middle of its duct, and part names, stopper labels and row dimensions were off too. All centred now.
- **Free labels** ("Add label") landed in three different places: where you dropped them on screen, one
  line higher in the PDF/PNG/SVG (often on top of the part), and centred on that corner in the DXF. All
  outputs now follow the screen.
- **DXF:** terminal numbers with three characters or more ran into each other (`X10X11X12`), and long
  names could leave their box. They now shrink to fit, like on screen. Short tags keep their size.

### Fixed — Thai words and symbols in the PDF, and Thai file names
- **Tone marks and vowels sit where they should** in the PDF: ที่, น้ำ, ตู้, ปั๊ม used to print with the marks
  on top of each other. Screen, PNG, SVG and DXF were never affected.
- **Thai now also prints in part tags, labels, part names and stopper labels.** Before, only the title
  block could print Thai in the PDF; everywhere else it came out as nonsense.
- **Symbols such as Ω, ≤, → and μ print correctly.** One of them used to garble the whole text around it
  ("10 kΩ" came out as "1 0  k ©"). A sign the font doesn't have prints as "?", never silently missing.
- **Downloads keep a Thai project name.** The PDF and PNG of "ตู้ควบคุมปั๊มน้ำ 1" were saved as "1.pdf".
- **Bundle ZIP:** two uploaded parts with the same name overwrote each other, so one DXF was missing from
  the ZIP. Each part now gets its own file.

### Added — a size nobody confirmed now shows on the drawing
- **+ Custom part** starts as a 60 × 60 mm box that nobody measured, and it used to print like any other
  part. Until you type both numbers it is now drawn **dashed** — on screen, in PDF/PNG/SVG and in the
  DXF — with the line **DASHED = SIZE NOT CONFIRMED** under the plate, and Validation names the part.
- New **Size confirmed** tick box on a custom part: tick it if the size really is 60 mm, or untick it to
  mark a size you typed as an estimate. A drawing with every size confirmed looks exactly as before.
- **Older projects:** a custom part that is still exactly 60 × 60 shows up dashed. For any other size the
  app can't know whether it was measured, so it stays solid.

### Added — zoom & pan on the read-only share page
- **The share-link page is now a real drawing viewer.** The drawing fills the window (slim header with
  the PDF/PNG/BOM downloads on top) instead of a 1100 px column, starts fitted to the whole plate, and
  can be zoomed down to the part tags: **scroll/trackpad** zooms at the cursor, **drag** pans,
  **double-click** zooms in, **pinch / one-finger drag** on phones and tablets, keys **+ − 0** and the
  **arrows**, and floating **− · % · + · Fit** buttons (% is relative to the whole-plate fit).
- Zoom re-lays-out the image instead of CSS-scaling it, so the vector drawing is re-rasterised and
  stays **crisp at every level** (up to 10 px/mm — a 2.5 mm tag reads at ~25 px). The drawing is still
  an `<img>` data URI (shared content can't execute), and it is now built **once** per load rather than
  on every re-render.
- Pure tested core `share/viewport.ts` (fit · zoom-about-a-point · pinch · limits · wheel delta);
  verified in a browser at desktop + phone size (no page scroll, pinch reaches the viewer).

### Added — "Backup: N h ago" chip for admins
- Admins see the age of the newest nightly backup next to their name in the toolbar — green when
  fresh, **red once it's over 2 days old** (or none has reported), amber if the status can't be read.
  Click it to open the **Nightly backup** workflow on GitHub; it refreshes when you come back to the
  tab. Members never see it. Catches every way a backup can stop (schedule disabled, secret expired,
  job failing) — not just the one that happened.
- The backup job now writes a small heartbeat (`system_status`: file · projects · size · time) after
  each successful upload; a failed heartbeat only warns (the backup is already safe).
- Pure tested core `lib/backupHealth.ts`. **Action needed once:** re-run `supabase/schema.sql`
  (adds `system_status` + RLS), then run the backup once from GitHub Actions — see PHASE2_SETUP.

### Fixed — backups can no longer stop (or skip) silently
- GitHub had auto-disabled the scheduled **Nightly backup** + **Supabase keep-alive** workflows after
  60 quiet days (no backups 2026-10-01 → 11-13, unnoticed). Both re-enabled and a fresh backup taken;
  a local monthly **watchdog** task now re-enables them if it happens again and triggers a backup.
- A missing secret used to make both jobs pass **green while doing nothing** — they now fail loudly
  (red run + GitHub's failure email).
- The backup now also covers **`profiles`** (names, admin flags) and **`project_events`** (the audit
  log). `project_revisions` stays out on purpose (storage quota) — see RISK_REVIEW Round 4.
- **Empty-table guard:** if `projects` ever comes back empty the job refuses to overwrite a backup with
  it, so an accidental wipe can't be rotated over the good restore points.

## [1.0.0] — 2026-07-25 — production-hardened

All three phases shipped and in real use, deployed on Cloudflare Pages + Render + Supabase and twice
security-reviewed. This release is the hardening pass that made the tool trustworthy in production:
real device linework in every export, a fix for the large-project export freeze, the company title
block rebuilt 1:1 from the measured template, an audit trail, and a fail-closed, CSP-guarded service.

### Added — real device linework in PDF/PNG/SVG exports
- **Uploaded parts no longer export as bare rectangles.** The vector drawing captured at upload
  (`svg_ref` — the same one the editor canvas overlays) is now embedded into the export renderer,
  scaled/rotated onto each part's footprint: PDFs carry the part's real linework as vectors, like a
  monochrome plot from GstarCAD. Applies to placed elements AND set members/caps; PNG/SVG get it too.
- Styled like a monochrome CAD plot: the ezdxf screen background is stripped, every stroke/fill maps
  to print black, white fills stay white (masks). Per-instance class/id namespacing so repeated parts
  can't collide. Parse failure falls back to the plain rectangle — never a broken drawing.
- Pure tested core `render/embedSvg.ts`; rect/custom/label parts unchanged. Embedded part SVGs are
  sanitized against stored XSS (strips `<script>`, `on*=`, `javascript:`, `<foreignObject>`).

### Added — audit log / activity trail
- **Who did what, when.** Every create / save / duplicate / delete / share / revoke on a cloud project
  is recorded (append-only `project_events`), shown as an **Activity** trail in the project's History
  dialog (⟲ in the Open list) beneath the restorable saves. Written best-effort by the client (never
  fails the operation it records), actor resolved from the session.
- Deletes stay auditable: the event is logged *before* the delete and the FK nulls its `project_id`,
  so a removed project's history survives (with its name snapshotted). No update/delete policies —
  the trail is append-only.
- **Action needed once:** re-run `supabase/schema.sql` (adds `project_events` + RLS; idempotent).

### Changed — drawing sheet now matches the company template 1:1 (measured)
- The engineer provided the real **Template.dxf**; the sheet spec is now **measured, not estimated**
  (every line and text height extracted from the DXF, normalized to A3): inner frame at 4.99/4.83 mm
  from the paper edge, title band 28.51 mm running below the frame **to the paper edge**, zone numbers
  1–10 top / letters A–F on **both** sides, the 8-row REFERENCE + REVISION tables with
  **BY/CHK/ENG/APPR as columns in each revision row** (the separate initials block is gone — those
  fields now print into the newest revision line), DESIGNER/CLIENT/TITLE boxes and the
  SCALE·PROJECT·DRAWING·SHEET·REV strip at their exact measured positions.
- Text sizes are the template's true CAD cap heights (labels 1.28 mm, values 2.13 mm, zones 2.56 mm):
  the DXF layout tabs use them natively; the PDF/PNG renderer converts cap→em so print size is
  identical. Locked by per-dimension unit tests; identical in `sheet.ts` and `dxf_build.py`.
  (The template DXF itself stays out of the public repo — only the measured numbers ship.)

### Fixed — PDF/PNG export froze the browser on large real projects (R2-4)
- A real 750×1060 layout (~300 placed devices) crashed the browser on PDF export: every placement
  embedded a **full copy** of its part's drawing, making a multi-megabyte SVG that svg2pdf parsed on
  the main thread. The linework embed is now **define-once / use-many**: each distinct part becomes a
  single `<defs>` entry and every placement is a one-line `<use>` with a transform.
- Measured on a 299-placement stress model with detailed (160-path) parts: export SVG **197 KB vs
  ~5.5 MB** before, page compose 10 ms, svg2pdf **0.95 s** (was: freeze), PDF 305 KB — with the
  linework verified rendering in the PDF, the PNG path and the share viewer.

### Security — service fails closed + block-id validated everywhere (hardening M1+M2)
- **Fail-closed auth.** A new `REQUIRE_AUTH=1` env flag makes a missing `SUPABASE_JWT_SECRET` a hard
  **503**, so a dropped secret on redeploy can no longer silently open `/upload` · `/export` · `/block`.
  Local dev (flag unset) still runs open. `/health` now reports `require_auth`. **Set `REQUIRE_AUTH=1`
  in the Render env** (added to `render.yaml`).
- **Block-id validation is now a single chokepoint** in `store.py` (`^[A-Za-z0-9_-]{1,80}$`, raising
  `InvalidBlockId`): every `path`/`put`/`exists` validates before any filesystem or Storage-URL use.
  This closes the gap where `/export` routed client-supplied `block_ref`s into `store.path()` without
  the check the `/block/{id}` route already had — a traversal `block_ref` now returns a clean **400**,
  never a file read or a 500. Verified end-to-end + harness-tested. (RISK_REVIEW R3 M1/M2.)

### Security — Content-Security-Policy + security headers (hardening M3)
- **`web/public/_headers`** ships a strict CSP (`script-src 'self'` — no `unsafe-inline`/`unsafe-eval`),
  plus `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and HSTS. This is
  the real backstop for the anonymous share viewer (blocks script execution even if the SVG sanitizer
  ever misses a vector). Verified locally under the exact CSP: app boots clean and all four export
  paths (SVG/PNG/PDF/BOM-PDF) run with zero violations. (RISK_REVIEW R3 M3.)

## [0.6.0] — 2026-07-14 — portable & shareable (Phase 3)

Phase 3 complete: a drawing no longer has to live in the cloud to leave with you, and a saved layout
can be shared read-only with anyone — no account required.

### Added — portable bundle export (Phase 3, part 1)
- **Bundle** button in the toolbar downloads `<name>.bundle.zip`: the layout JSON (the exact same
  envelope the ⬇/⬆ buttons use, so it re-imports directly) plus the **raw DXF of every placed uploaded
  part** (elements, set members, set caps — deduped) and a README. Nothing about a drawing stays
  trapped in a cloud bucket — "free + portable, every layer" (CLAUDE.md §5).
- New service endpoint `GET /block/{id}` serves a retained equipment DXF (auth-guarded like /export;
  id regex-validated — traversal-safe; clean 404 with a re-upload hint when a block is gone). A missing
  block fails the bundle loudly rather than shipping an incomplete ZIP.
- Pure tested core `model/bundle.ts` (manifest + ZIP-safe names); `test_block.py` harness runs in CI.

### Added — read-only share links (Phase 3, part 2 — Phase 3 complete)
- **Share** button (on a saved cloud project) creates a revocable link — `?share=<token>` — that anyone
  can open **without an account**: a read-only viewer showing the **latest saved version** (never
  unsaved editor work), rendered by the same engine as the editor, with PDF/PNG/BOM-sheet downloads.
  No editing, no DXF, no service dependency for the viewer.
- Security model: RLS stays closed. The only anonymous door is a `SECURITY DEFINER` RPC that answers
  an **exact 32-byte token match** and returns just the layout + the shared-catalog items it references
  (never listable, never the whole catalog). Revoke = clear the token; the link dies instantly.
- **Action needed once:** re-run `supabase/schema.sql` (adds `projects.share_token` + the
  `shared_project` RPC).

## [0.5.0] — 2026-07-10 — drawing sheets

Exports stop being bare geometry and become real drawing sheets: the company frame + title block on
PDF/PNG **and** as paper-space layout tabs in the DXF, a printable BOM sheet, correct CAD text sizing,
and Thai title support.

### Added — drawing sheets: frame + AMR title block on every export
- **Exports are now drawing sheets, not bare geometry.** PDF/PNG compose the real AMR sheet template
  (reproduced from the engineer's shop drawings): border + **zone grid** (1–10 / A–F), and the full
  bottom band — REFERENCE DRAWING NO./DESCRIPTION table, REMARK, REV/DATE/DESCRIPTION history,
  BY/CHK/ENG/APPR initials, DESIGNER/CLIENT/TITLE, and the SCALE · PROJECT NO. · DRAWING NO. ·
  SHEET · REV. cells. The **computed scale** (e.g. 1:10) prints in the SCALE cell.
- **DXF gets a paper-space "A3 SHEET" layout tab** — frame + title block at true paper mm and a
  **viewport** onto the plate at the nearest standard scale (1:1…1:100). Model space is untouched
  (blocks stay countable); open the layout tab in GstarCAD for a plot-ready sheet.
- **Title-block fields** (title line 2, project/drawing/sheet no., rev + date + description,
  BY/CHK/ENG/APPR, client, designer) are edited in the Plate panel, save with the project, and print
  blank when unset — never invented.
- **Sheets are always landscape** (house style) — a tall plate prints smaller instead of flipping the
  page to portrait. **Zone references** are drawn **once** — numbers along the top, letters down the
  left — and the drawing keeps a **≥10 mm gap** from the frame/band on all sides.

### Added — BOM as a printable drawing sheet (PDF)
- The BOM dialog now downloads a **multi-page vector PDF of real drawing sheets**: the AMR frame +
  title block with the BOM table (ITEM NO. · DESCRIPTION · MANUFACTURER · MODEL · QTY) laid out in the
  draw area. Long cells word-wrap and grow their row; rows **paginate** when the page fills, the column
  header repeats on every page, and multi-page runs are numbered ("PAGE 2 OF 3"). Uses the app's paper
  choice (A4/A3, landscape); the SCALE cell prints "-" (a BOM sheet has no scale). CSV export stays.
- Same data rules as the table: "-" for unentered fields, "*" marks unconfirmed size estimates, tag
  runs collapse to ranges (B101-B112). Pure tested core in `model/bomsheet.ts`.
- **Matched to the engineer's real BOM sheet** (2026-07-08): the table is a centred block ~0.65 of the
  draw-area width, DESCRIPTION dominant and MANUFACTURER/MODEL/QTY slim; heading reads "BILL OF
  MATERIALS". No Total-parts row on the drawing sheet (the total stays in the on-screen dialog + CSV).

### Added — BOM in the DXF too (complete CAD drawing set)
- **The exported DXF now carries the BOM as its own paper-space layout tab** ("BOM", or "BOM 1…N" when
  it paginates) — the same AMR frame + title block as the "A3 SHEET" layout, with the BOM table laid
  out in the draw area. Open either tab in GstarCAD and plot: the single .dxf is now the whole set
  (layout sheet + BOM sheet), not just the geometry.
- The BOM **count stays the single tested TS core** (`buildBom`): the frontend sends the already
  aggregated + ITEM NO.-collapsed rows in the export payload; the service only lays them out (never
  re-counts). The table layout mirrors `model/bomsheet.ts` in `dxf_build.py`, sharing the frame/title
  block with the layout sheet via one `_sheet_chrome` helper.
- **Smaller BOM row font** (2.6 → 2.0 mm) and a widened word-wrap estimate so long all-caps lines stay
  inside their column in true-Arial DXF and PDF; heading is just "BILL OF MATERIALS".

### Changed — App.tsx split into focused modules (hardening #8, part 1)
- Pure refactor, no behaviour change: the 1190-line shell is now ~500 lines of state + wiring, with
  the views extracted to `editor/Toolbar`, `editor/LibrarySidebar`, `editor/PropertiesPanel`,
  `editor/OpenDialog`, and the cloud project handlers (open/save/duplicate/folders/history +
  stale-save guard) grouped into a `store/useCloudProjects` hook. Verified by a browser smoke test
  plus all checks.

### Fixed — GstarCAD text overlap on the DXF sheets (cap-height vs em-size)
- **Root cause:** DXF TEXT height means **capital-letter height** in AutoCAD/GstarCAD (TrueType rule),
  while the browser's `font-size` means **em size** — Arial caps are only ~0.72 em. The same "2.0mm"
  therefore rendered ~1.4× larger *and wider* in CAD, pushing long BOM descriptions through the
  MANUFACTURER border, even though the PDF was clean.
- **Fix:** paper-space sheet text (title block + zone labels + BOM table) converts its em-spec heights
  by `ARIAL_CAP_PER_EM` (0.716) in one place (`dxf_build._sheet_chrome`), so the DXF layout tabs now
  render **identically to the PDF sheets** and the wrap budget holds in CAD. Model-space text is
  untouched. Harness asserts the conversion (2.0mm rows land as 1.432mm TEXT height).

### Fixed — Thai titles in the PDF exports (embedded Sarabun font)
- **A Thai project name/title garbled in the exported PDF** — jsPDF's built-in fonts are Latin-only
  (Arial itself carries no Thai glyphs). The engineer's real titles ARE Thai, so this would have
  shipped a broken title block. **Arial stays the sheet default**; only text runs that actually
  contain Thai opt into the bundled **Sarabun** (OFL, the standard Thai document font) — so a
  Latin-only sheet is pure Arial/Helvetica (no font embedded), and a Thai title embeds just the
  Sarabun subset it needs.
- Verified end-to-end in a real browser: a Latin-only PDF contains zero Sarabun (14.7 KB, Helvetica),
  while a Thai-title PDF embeds Sarabun as a Type0 CID font whose glyphs decode back to the correct
  Thai codepoints. The DXF stores Thai intact through a write/read round-trip (harness-asserted).
  License file ships alongside the font (`web/src/assets/Sarabun-OFL.txt`).

## [0.4.0] — 2026-07-06 — real shop tool

The editor grows into an everyday panel-shop tool: a shop-format Bill of Materials, multi-user safety
nets (nothing silently lost or clobbered), duplicate/branch, terminal-set caps and insert-into-row,
CAD-style bulk selection, folders, and a first hardening pass.

### Added — BOM (Bill of Materials)
- **BOM toolbar button** opens a parts list shaped to the shop-drawing BOM —
  **ITEM NO. (equipment tags) · DESCRIPTION · MANUFACTURER · MODEL · QTY**. Every placed element counts 1,
  a set of N counts N (its auto-tags B101… expand into ITEM NO.), aggregated by part. Locked stopper+label
  pairs tally as the stopper plus one collapsed **"Label for stopper"** line; unconfirmed sizes flagged (`*`).
- **Per-part BOM data** — `manufacturer` / `model` / `description` are entered in the upload dialog and
  editable later, either on a selected placed part (the panel's "BOM details") or via the library's **✎ Edit
  part** dialog. Human-entered, never invented (CLAUDE.md §0); unentered fields show **"-"**. Shared parts
  persist them in `library_items` (re-run `supabase/schema.sql` once to add the columns).
- **Manual BOM-only rows** — items **not on the plate** (RTU cabinet, name plates, lamp/fluorescent, fans,
  outlets); they merge in after the counted device rows and into the CSV, and save with the project.
- **ITEM NO. collapses consecutive tags to ranges** — a run of 3+ consecutive tags shows as `first-last`
  (`R101…R111` → `R101-R111`; `1…16` → `1-16`). **Download CSV** (Excel-friendly) for ordering.
  Deterministic, derived only from the model — the pure core (`model/bom.ts`) is unit-tested, no AI.

### Added — DIN-rail alignment from the DXF origin
- **Uploaded devices remember their own 0,0 as the rail datum.** The service reads the DXF origin at upload
  and derives the **rail offset** (top→origin), so a row of different-height devices aligns by their **DIN-rail
  hook line** instead of by bounding-box centre. The upload dialog shows a **"Rail line (mm from top)"** field
  (pre-filled from the origin, editable); it falls back to centre when the origin lands outside the outline.
  (No AI — a measured geometric datum, human-confirmed.)

### Added — unsaved-changes guard (RISK_REVIEW R2)
- **You can no longer silently lose work.** The editor tracks unsaved changes (an **"● unsaved"**
  chip shows in the toolbar) and warns before every discard path: closing/reloading the tab
  (`beforeunload`), **New**, and **Open** (cloud or file). Undoing back to the last-saved state reads
  as clean again.
- **Crash-safe draft** — while dirty, a working copy is written to `localStorage` (debounced 2 s). On
  the next launch you're offered a restore; a restored draft stays *unsaved* until you actually Save.

### Added — multi-user safety (RISK_REVIEW R3)
- **Stale-save guard** — projects are team-shared with last-write-wins, so two people could silently
  clobber each other. Save now does a **compare-and-set** against the version you opened; if someone
  saved in between, you're warned (**"⚠ <name> saved this at <time>, after you opened it"**) and choose
  to **overwrite** or **keep your work unsaved** (nothing lost — you can ⬇ download or Open theirs).
- **"saved by <name> <when>"** shows in the top bar and on every row of the Open list, so you can see
  who touched a layout last before you edit it.

### Added — duplicate a project
- **Duplicate** (toolbar, cloud) forks the **current** layout — including unsaved edits — into a brand-new
  project (prompts for a name, default "Copy of …"), then switches you onto the copy; the original row is
  left untouched. **⧉ per row in the Open dialog** copies a **saved** project without opening it (template
  copies). Both reuse the normal insert path — no schema change.

### Added — set caps (end covers) & insert-into-row
- **Sets can start/end with a cap device** (e.g. a D-DS2.5 end cover on a DS2.5 strip): pick optional
  **start/end** parts in the Add-a-set form, or add them to a **set already placed**. Caps are part of the
  set — they move/rotate/pack/delete with it, sit **rail-aligned**, count in the BOM (untagged, 1 per side),
  export as their own countable DXF blocks, and survive Explode.
- **⇤⇥ Insert beside…** (element + set panels): pick a part, side (left/right) and quantity in a small
  dialog — the row **shifts open automatically** (downstream only; cluster spacing, whole sets and locked
  pairs preserved; locked parts stay put) and the new part drops in flush, rail-aligned to the anchor.

### Added — bulk selection (marquee, select-row, Ctrl+A)
- **Shift+drag rubber-band selection** with the CAD window/crossing rule: drag **left→right** (solid
  blue) selects only what's **fully inside**; **right→left** (dashed green) selects anything **touched**
  — GstarCAD muscle memory. Sweeps are additive; the box picks up devices + labels only (never wire ducts).
- **⬌ Select row** — one click selects every device sharing the anchor's DIN-rail line, plus their labels.
  **Ctrl+A** selects all devices+labels; **Esc** clears the selection.

### Added — folders for layouts
- Group layouts into **team-shared folders** (one level) — e.g. all the cabinets of one job under
  "Job X". The **Open dialog is now grouped**: collapsible folder sections (with a count) + an **Unfiled**
  section, ordered by most-recent activity. **+ New folder**, rename (✎) / delete (✕, layouts move to
  Unfiled — never deleted), and a per-layout **▾ move** dropdown.
- Needs a one-time `supabase/schema.sql` re-run (adds `folders` + `projects.folder_id` + RLS).

### Added — project history + nightly backup (RISK_REVIEW R1)
- **Every Save keeps a revision** (`project_revisions`, last 20 per project, DB-trimmed). The Open
  dialog's **⟲ History** lists them; **Restore loads that version into the editor as *unsaved* work** —
  the live project is untouched until you Save. One bad save no longer destroys a drawing. Re-run
  `supabase/schema.sql` once.
- **Nightly backup** (`.github/workflows/backup.yml`) dumps projects + shared library + allowlist to a
  **private** Supabase Storage bucket `backups`, rotating by day-of-month. Needs the `backups` bucket +
  a `SUPABASE_SERVICE_KEY` Actions secret (kept out of GitHub artifacts — the repo is public).

### Changed — part tags match the shop drawings
- **Smaller, centered, horizontal part tags.** Tags were a fixed 10 mm and rotated 90° when wider than the
  part. They're now **3.5 mm** by default and **2.5 mm** for the **Terminal-blocks** category — centered
  just above each part, never rotated, and shrunk to fit if a tag would overflow a narrow part. Applied
  identically in the editor, SVG/PDF/PNG, and DXF.
- **Sets are auto-numbered in place** — a set with a tag start now draws its member tags (`B101…B112`,
  `RM1…RM4`) directly, so you no longer have to **explode** it to get the numbers.
- **Label-plate text stays inside the plate** — a long marker no longer overflows past the ends of its
  label plate (vertical text fit to the plate, shrinking as needed).

### Changed — top-bar tidy-up
- **Project name reads as an editable field** — a bordered box with a ✎ pencil and an "Untitled project"
  placeholder, instead of static grey text.
- **Toolbar regrouped by purpose** — File · History · View · Export · Help + status + account. Same
  buttons, clearer order. **Removed "Snap 1mm"** (a coarse whole-mm drag grid superseded by Align, typed
  X/Y, and 1 mm arrow-nudge).

### Changed — parts listed alphabetically
- Every part list — the sidebar under each category, **ADD A SET**, the start/end **cap** pickers, and
  the **Insert beside** dialog — now sorts **A→Z by name** (numeric-aware, case-insensitive) instead of
  by the order parts were added. Presentation only.

### Hardening (RISK_REVIEW R4–R6)
- **Upload size cap** — the DXF service reads in chunks and rejects anything over **20 MB** (413), so a
  huge/wrong file can't OOM the free-tier instance for everyone. (R4)
- **Safer shared-part delete** — the delete confirm warns that a **shared** part may be used by *other*
  saved projects, and the current-layout check now includes set caps. (R5)
- **Orphan cleanup on save** — unplaced per-instance label-plate/custom parts are dropped from the saved
  project; uploaded parts are always kept even if not yet placed. (R6)

## [0.3.0] — 2026-06-09 — goes multi-user (Phase 2 foundation)

The tool becomes a team tool: Supabase auth behind an email allowlist, cloud-saved projects, a durable
shared equipment library backed by Storage, and the AMR house-style library reorganization — while
still degrading to a pure local editor with no backend.

### Added (Slice 1 — auth + cloud-saved projects)
- **Supabase auth** with an **email allowlist** (RLS-enforced): sign in with GitHub/Google; only
  allow-listed emails get access; first login sets a display name.
- **Cloud-saved projects** — New / Save / Open / list the team's layouts (shared, last-write-wins); each
  layout (and its non-seed library items) stored as JSON. See `supabase/schema.sql`.
- **Local-only graceful degrade** — with no Supabase env the editor runs exactly like Phase 1, plus
  **⬇ / ⬆ JSON** local save/open as a fallback.
- Keep-alive cron, a provisioning guide (`docs/PHASE2_SETUP.md`), and persistence round-trip tests.

### Added (Slice 2 — durable + shared equipment library, secured service)
- **Durable uploaded parts** — the ezdxf service stores blocks in **Supabase Storage** (with a local
  cache), so a part survives a Render restart/redeploy. `store.py` keeps its tiny `put`/`path` interface.
- **Shared equipment library** — on upload, a checkbox offers **"Add to the shared library"**: shared
  parts live in a `library_items` catalog (add-by-anyone, delete admin-only) usable in every project by
  everyone; unticked uploads stay project-local. The catalog loads on sign-in.
- **Secured service** — `/upload` and `/export` validate the Supabase JWT when `SUPABASE_JWT_SECRET` is
  set (open in local dev). The frontend sends the bearer token.

### Changed (library reorg — AMR house style)
- **Empty starting library** — the editor opens on a **blank plate** and the palette categories start
  empty; you build the library by **uploading** parts.
- **Categories** are now: 1 Power & protection · 2 Control & comms · 3 Relays · 4 Terminal blocks ·
  5 Ground bar · 6 Stopper · 7 Slim Stopper · 8 Accessories. Empty categories still show so the
  structure is visible.
- **Upload picks a category** (dropdown in the confirm modal); shared uploads store it (`library_items.band`
  — re-run `supabase/schema.sql` once to add the column).
- **Stopper with Label → "Add label plate"** — select a placed stopper-category part and drop a same-size
  label plate on it as a locked pair.

### Fixed (labelled-stopper readability + sidebar tooltip)
- **Labelled stoppers read in CAD** — the DXF export now masks a labelled stopper's geometry with a
  `WIPEOUT` so the centered marker is visible in GstarCAD.
- **Label faces the other way** — the marker text is rotated 180° from before (now `rot + 90`) across the
  editor, SVG/PDF/PNG and DXF, so all paths agree.
- **Sidebar tooltip** shows the part **name** (plus its size) when hovering a library part.
- **Pack / centre keep a label plate locked to its stopper** — a row's auto-pack, the ↕ centre, and
  overflow counting no longer treat a coincident label plate as its own device.

## [0.2.0] — 2026-06-06

Phase-1 enhancements: terminal accessories, a generic placeholder part, and a block-based DXF export.

### Added
- **Stopper** and **Stopper with Label** terminal parts (Band 4). The label is a same-footprint marker
  plate with centered vertical text (blank until tagged). The two are placed as a **locked pair** —
  they **move (drag + arrow-nudge, with live follow), rotate, and delete together** — while staying
  distinct objects so a BOM / CAD count tallies 1 stopper + 1 label.
- **Custom part** — a user-defined placeholder device for parts without a CAD file. A plain rectangle
  you **size and name per-instance** (Part No / Width / Height in the panel); the model/part number is
  drawn **centered inside, auto-fit so it never overflows**, with the tag shown above.

### Changed
- **DXF export now places every part as a named block** (`EQ_<lib_key>`), not just uploaded-DXF parts.
  Elements and set members alike are countable in CAD's *Count Block*; rect/symbol parts were previously
  plain rectangles. Label plates and custom parts also emit their centered marker / part-number text.

### Fixed
- Marker plates (the stopper label) are excluded from overlap detection, so their intentional
  coincidence with the stopper no longer raises a false "overlap" warning.

## [0.1.0] — 2026-06-05 — Phase 1

First complete single-user release: a manual-first cabinet back-plate editor that exports a real DXF
plus PDF/PNG/SVG, all rendered from one JSON model.

### Added
- **Editor** — drag/drop parts from a seeded library; move/rotate; resize equipment only by typed mm;
  multi-select (Shift-click), arrow-key nudge, undo/redo; zoom/pan.
- **Wire ducts** — side + row ducts; drag-snap exactly onto any of the 4 plate borders and onto
  perpendicular duct edges; row ducts auto-span between the side ducts on creation, with a one-click
  **Fit width** to re-span.
- **Rows** — auto-detected between ducts, each height dimensioned in the right margin and editable by
  clicking its dimension; **Pack** a row from the left duct; **center** devices vertically.
- **Terminal sets & labels** — auto-tagged sets; anchored labels.
- **Validation** — overlap, too-tight clearance and plate-overflow warnings, each flagged with a
  human-readable message (warn-but-allow, never silently coerced).
- **Exports** — DXF via the ezdxf service (layers DUCT/EQUIP/TEXT/GROUND, 1:1 or 1:100, monochrome so it
  prints black in CAD); PDF/PNG/SVG in-browser, auto-fit to A4/A3 with scale printed in the title line.
- **Equipment DXF upload** — drag-drop a `.dxf` to measure and add a part to the library.
- **ezdxf service** — stateless FastAPI service with `upload` and `export` endpoints.
- **Docs & scaffolding** — README with rendered showcase drawings, SKILL.md, CLAUDE.md, RUNNING.md,
  DEPLOY.md, CONTRIBUTING.md, SECURITY.md, CI workflow, issue/PR templates, MIT license.

### Notes
- AI is socketed but **off** on every path (`AI_ENABLED=false`).
- Library dimensions marked `confirm:true` are estimates pending datasheet/DXF measurement; the IDEC
  FC6A-D16 was measured from its DXF at 70.19 × 103.29 mm.

[Unreleased]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v1.2.0...HEAD
[1.2.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v1.1.1...v1.2.0
[1.1.1]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.6.0...v1.0.0
[0.6.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.5.0...v0.6.0
[0.5.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.3.0...v0.4.0
[0.3.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.2.0...v0.3.0
[0.2.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/Taam4142/cabinet-layout-generator-v2/releases/tag/v0.1.0
