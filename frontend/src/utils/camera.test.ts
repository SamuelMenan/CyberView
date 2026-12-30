import { expect, it } from "vitest";

import { cameraPicture } from "./camera";

it.each([
  ["SONY DSC-H70", "white"],
  ["SONY DCR-SR68", "camcorder"],
  ["Canon VIXIA HF R20", "camcorder"],
  ["Panasonic DMC-FZ18", "black"],
  ["NIKON COOLPIX S210", "black"],
  ["Canon PowerShot A530", "grey"],
  ["Unheard Of 3000", "white"],
  [null, "white"],
  [undefined, "white"],
])("gives %s its picture", (model, picture) => {
  expect(cameraPicture(model)).toBe(`/cameras/${picture}.png`);
});
