You are helping me make a character file for Correspondence, an online character sheet for Mage: The Ascension 20th Anniversary (M20).

I will give you my character: a filled-in sheet, a PDF, a photo of my paper sheet, or a description. Turn it into ONE JSON object in exactly the format of the template below.

Rules:
- Output only the JSON, in a single ```json code block. No commentary before or after it.
- Keep every key and every standard trait from the template, including traits rated 0, so the sheet shows the full lists. Replace the template's values with mine.
- Ratings are whole numbers: Attributes 1-5, Abilities 0-5, Spheres 0-5, Backgrounds 0-5, Arete 1-10, Willpower 1-10, Quintessence and Paradox 0-20.
- Put Abilities that aren't in the standard lists in "otherTraits" with their group (Talents, Skills or Knowledges).
- "id" is my character's name in lowercase with hyphens, e.g. "ada-wren".
- Dice pools, weapon attacks and damage are trait names joined with +, spelled exactly as on the sheet, e.g. "Dexterity + Firearms" or "Strength + 1".
- For each rote, "highest" is the highest Sphere rank it uses and "type" is "coincidental" or "vulgar".
- If my sheet doesn't say something, leave it as "" or [] or 0. Don't invent stats, names or history.
- Set "portrait" and "token" to "". I'll add images in the sheet app.
- If something on my sheet doesn't fit the format, put it in the closest text field (a note, tip or "freebieNote") rather than dropping it.

When you're done, tell me in one line which fields you left empty because my sheet didn't cover them.

The full format, with descriptions of every field, is published at:
https://azereki.github.io/m20-correspondence/sheets/character.schema.json
