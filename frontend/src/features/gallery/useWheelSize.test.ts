/* @vitest-environment jsdom */
import { renderHook } from "@testing-library/react";
import type { WheelEvent } from "react";
import { beforeEach, describe, expect, it } from "vitest";

import { THUMB_STEPS } from "../../services/thumbs";
import { useSettings } from "../../store/settings";
import { useWheelSize } from "./useWheelSize";

const wheel = (deltaY: number, timeStamp: number, ctrlKey = true) => ({ deltaY, timeStamp, ctrlKey }) as WheelEvent;
const step = () => useSettings.getState().thumbStep;

describe("useWheelSize", () => {
  beforeEach(() => useSettings.getState().setThumbStep(THUMB_STEPS[0]));

  it("grows one step per gesture and stops at the ends", () => {
    const { result } = renderHook(useWheelSize);
    result.current(wheel(-100, 1000));
    result.current(wheel(-100, 1050));
    expect(step()).toBe(THUMB_STEPS[1]);
    result.current(wheel(100, 2000));
    result.current(wheel(100, 3000));
    expect(step()).toBe(THUMB_STEPS[0]);
  });

  it("leaves plain scrolling alone", () => {
    const { result } = renderHook(useWheelSize);
    result.current(wheel(-100, 1000, false));
    expect(step()).toBe(THUMB_STEPS[0]);
  });
});
