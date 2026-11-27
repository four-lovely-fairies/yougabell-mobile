import { act, render } from "@testing-library/react-native";
import React from "react";
import { AccessibilityInfo } from "react-native";

import { AnimatedSplash, SPLASH_TIMING } from "../animated-splash";

async function flushPromises() {
  await act(async () => {
    await Promise.resolve();
  });
}

function advance(ms: number) {
  act(() => {
    jest.advanceTimersByTime(ms);
  });
}

describe("AnimatedSplash", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("처음 그려지면 onShown을 한 번 호출한다", async () => {
    const onShown = jest.fn();
    render(<AnimatedSplash ready={false} onShown={onShown} onFinish={jest.fn()} />);
    await flushPromises();

    expect(onShown).toHaveBeenCalledTimes(1);
  });

  it("웹이 먼저 준비돼도 2초가 지나야 사라진다", async () => {
    const onFinish = jest.fn();
    render(<AnimatedSplash ready onShown={jest.fn()} onFinish={onFinish} />);
    await flushPromises();

    advance(SPLASH_TIMING.minDuration - 1);
    expect(onFinish).not.toHaveBeenCalled();

    advance(1);
    expect(onFinish).not.toHaveBeenCalled();
    advance(SPLASH_TIMING.fadeOut);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("2초가 지나도 웹이 준비될 때까지 기다린다", async () => {
    const onFinish = jest.fn();
    const view = render(
      <AnimatedSplash ready={false} onShown={jest.fn()} onFinish={onFinish} />,
    );
    await flushPromises();

    advance(SPLASH_TIMING.minDuration + SPLASH_TIMING.fadeOut);
    expect(onFinish).not.toHaveBeenCalled();

    view.rerender(<AnimatedSplash ready onShown={jest.fn()} onFinish={onFinish} />);
    advance(SPLASH_TIMING.fadeOut);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });

  it("웹이 끝내 응답하지 않으면 최대 대기 시간 뒤 사라진다", async () => {
    const onFinish = jest.fn();
    render(<AnimatedSplash ready={false} onShown={jest.fn()} onFinish={onFinish} />);
    await flushPromises();

    advance(SPLASH_TIMING.maxWait);
    advance(SPLASH_TIMING.fadeOut);
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
