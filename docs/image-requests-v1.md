# Photos still needed (v1)

No free photo was found that really shows these two toppings, so the site shows a plain "Photo coming soon" tile for them.

**How to add one:** make the picture in ChatGPT, save it under the exact file name below, and put it in `assets/photos/`
(replace the file that is there). The site picks it up by itself. Use a square picture; 600 × 600 or larger is fine,
but keep the file under 300 KB if you can. On GitHub: open the `assets/photos` folder, **Add file → Upload files**, drop it in, commit.

| Item | Exact file name |
|---|---|
| White Crystal Pearls (Trân châu trắng) | `crystal-pearls.jpg` |
| Aloe Vera (Nha đam) | `aloe-vera.jpg` |

## Prompts to paste into ChatGPT

**crystal-pearls.jpg**

> Realistic close-up food photograph, square 1:1. A small white ceramic bowl full of white crystal boba: round, translucent, colourless konjac pearls about 8 mm wide, glossy with light syrup. Light wooden table, soft daylight from the left, shallow depth of field, bowl centred and filling about 70% of the frame. Natural colours, looks like a real camera photo. No text, no logo, no people, no illustration style.

**aloe-vera.jpg**

> Realistic close-up food photograph, square 1:1. A small clear glass bowl full of peeled aloe vera cut into 1 cm cubes: transparent, pale green-white, wet and glossy in light syrup. One short piece of cut aloe leaf beside the bowl. Light wooden table, soft daylight from the left, shallow depth of field, bowl centred and filling about 70% of the frame. Natural colours, looks like a real camera photo. No text, no logo, no people, no illustration style.

After replacing a file, add a credit line to that item in `data/menu.js` so the credits page is honest:
`"credit": { "author": "Pearlie", "license": "Own image, made with ChatGPT", "title": "AI-generated photo" }`
Then delete its row from the table above.

## Optional: real photos that match, but not in every detail

These are real photos of the right kind of drink. Replace them the same way if you want a closer match.

| File name | What the photo shows | What differs from the description |
|---|---|---|
| `mango-pomelo-tea.jpg` | mango iced tea | no pomelo pulp visible |
| `lychee-rose-tea.jpg` | iced lychee tea with a whole lychee and mint | the rose water cannot be seen |
| `coconut-pandan-slush.jpg` | icy coconut shake in a green glass | pandan is not named by the photographer |
| `white-peach-oolong.jpg` | peach iced tea | the kind of tea is not named |
| `passion-fruit-green-tea.jpg` | iced passion fruit drink with seeds | the green tea cannot be seen |
| `strawberry-jasmine.jpg` | iced fruit tea with a strawberry | the kind of tea is not named |
| `lychee-jelly.jpg` | nata de coco cubes | plain coconut jelly, before the lychee syrup |
| `popping-boba.jpg` | red popping boba in a drink | shown in a glass, not in a bowl |
