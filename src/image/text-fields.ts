/**
 * What each field of the screen holds of a document's text, in characters: the one place that says so. The HUD and the
 * cards draw these fields and the documents' readers admit no longer text, so nothing read is cut or refused as it is
 * drawn. A field's characters are the text tiles' (`TEXT_CHARACTERS`), which every font and the small print draw.
 */
export const TEXT_FIELDS = Object.freeze({
  /** A rival's message on the HUD: the line, the text grid's 40 columns, and over it the speaker with a colon after. */
  message: 40,
  speaker: 39,
  /** The stage's digits after STAGE on the HUD. */
  stageDigits: 3,
  /**
   * A vehicle's name, its manufacturer, a space and its model: the speaker of its messages, and its card's title in two
   * lines of 26.
   */
  vehicleName: 39,
  /** Its period, the tag beside DATA's tabs. */
  period: 38,
  /** Its model year, official label and engine label, which SHEET writes on one line and DATA one in a cell. */
  modelYear: 4,
  officialLabel: 14,
  engine: 4,
  /**
   * A color's display name, the longest Ferrari's VERDE SCURO METALLIZZATO (K, 2026-11-19), in the small print where
   * the normal font cannot hold it.
   */
  colorName: 24,
});
