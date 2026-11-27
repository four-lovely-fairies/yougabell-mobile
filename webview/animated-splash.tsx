import { useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Animated,
  Easing,
  type ImageStyle,
  StyleSheet,
} from "react-native";

// 네이티브 스플래시(app.json expo-splash-screen)는 같은 보라 배경에 빈 이미지만 띄운다.
// 이 화면이 그 위를 이어받아 워드마크를 조각별로 디졸브시키고, 2초가 지나고
// WebView 로드가 끝나면 사라진다. 워드마크는 기존 스플래시 이미지를 그대로 잘라 쓴다.
const SPLASH_IMAGE = require("../assets/images/splash-icon.png");

export const SPLASH_BACKGROUND = "#9572FF";

const SOURCE_WIDTH = 1068;
const SOURCE_HEIGHT = 402;
const DISPLAY_WIDTH = 178; // 기존 app.json imageWidth와 같은 크기
const SCALE = DISPLAY_WIDTH / SOURCE_WIDTH;
const DISPLAY_HEIGHT = SOURCE_HEIGHT * SCALE;

// splash-icon.png 픽셀 기준. 글자 사이 투명 간격의 가운데에서 자른다.
// "Yo"는 글자가 붙어 있어 한 조각으로 움직인다.
const WORDMARK_CUTS = [0, 311, 425, 542, 660, 778, 888, 938, SOURCE_WIDTH];
const TAGLINE_TOP = 269;

export const SPLASH_TIMING = {
  firstDelay: 100,
  stagger: 70,
  pieceDuration: 800,
  taglineDelay: 800,
  minDuration: 2000,
  fadeOut: 400,
  // WebView가 끝내 응답하지 않아도 스플래시에 갇히지 않도록 하는 상한.
  maxWait: 8000,
} as const;

type Piece = { x: number; y: number; width: number; height: number; delay: number };

const PIECES: Piece[] = [
  ...WORDMARK_CUTS.slice(0, -1).map((x, index) => ({
    x,
    y: 0,
    width: WORDMARK_CUTS[index + 1] - x,
    height: TAGLINE_TOP,
    delay: SPLASH_TIMING.firstDelay + index * SPLASH_TIMING.stagger,
  })),
  {
    x: 0,
    y: TAGLINE_TOP,
    width: SOURCE_WIDTH,
    height: SOURCE_HEIGHT - TAGLINE_TOP,
    delay: SPLASH_TIMING.taglineDelay,
  },
];

const EASE_OUT = Easing.bezier(0.2, 0.7, 0.2, 1);

type AnimatedSplashProps = {
  /** WebView 로드(또는 실패)가 끝났는지 */
  ready: boolean;
  /** 이 화면이 처음 그려졌을 때. 여기서 네이티브 스플래시를 내린다. */
  onShown: () => void;
  /** 사라지는 애니메이션까지 끝났을 때 */
  onFinish: () => void;
};

export function AnimatedSplash({ ready, onShown, onFinish }: AnimatedSplashProps) {
  const progress = useRef(PIECES.map(() => new Animated.Value(0))).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [minElapsed, setMinElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const finishing = useRef(false);
  const finishTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const callbacks = useRef({ onShown, onFinish });
  callbacks.current = { onShown, onFinish };

  useEffect(() => {
    callbacks.current.onShown();

    let cancelled = false;
    const showAll = () => {
      progress.forEach((value) => value.setValue(1));
      setMinElapsed(true);
    };
    const minTimer = setTimeout(() => setMinElapsed(true), SPLASH_TIMING.minDuration);
    const maxTimer = setTimeout(() => setTimedOut(true), SPLASH_TIMING.maxWait);

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (cancelled) return;
        if (reduceMotion) {
          showAll();
          return;
        }
        Animated.parallel(
          progress.map((value, index) =>
            Animated.timing(value, {
              toValue: 1,
              duration: SPLASH_TIMING.pieceDuration,
              delay: PIECES[index].delay,
              easing: EASE_OUT,
              useNativeDriver: true,
            }),
          ),
        ).start();
      })
      .catch(() => {
        if (!cancelled) showAll();
      });

    return () => {
      cancelled = true;
      clearTimeout(minTimer);
      clearTimeout(maxTimer);
      if (finishTimer.current) clearTimeout(finishTimer.current);
    };
  }, [progress]);

  useEffect(() => {
    if (finishing.current) return;
    if (!timedOut && !(minElapsed && ready)) return;

    finishing.current = true;
    Animated.timing(fade, {
      toValue: 0,
      duration: SPLASH_TIMING.fadeOut,
      easing: Easing.in(Easing.quad),
      useNativeDriver: true,
    }).start();
    finishTimer.current = setTimeout(
      () => callbacks.current.onFinish(),
      SPLASH_TIMING.fadeOut,
    );
  }, [fade, minElapsed, ready, timedOut]);

  return (
    <Animated.View
      testID="animated-splash"
      style={[styles.container, { opacity: fade }]}
    >
      <Animated.View style={styles.mark}>
        {PIECES.map((piece, index) => {
          const value = progress[index];
          const imageStyle = sourceImageStyle(piece);
          return (
            <Animated.View
              key={`${piece.x}-${piece.y}`}
              style={[
                styles.piece,
                {
                  left: piece.x * SCALE,
                  top: piece.y * SCALE,
                  width: piece.width * SCALE,
                  height: piece.height * SCALE,
                  opacity: value,
                  transform: [
                    { translateY: value.interpolate({ inputRange: [0, 1], outputRange: [4, 0] }) },
                    { scale: value.interpolate({ inputRange: [0, 1], outputRange: [1.04, 1] }) },
                  ],
                },
              ]}
            >
              {/* 흐린 사본이 먼저 보이고 또렷한 이미지로 넘어가며 디졸브 느낌을 낸다. */}
              <Animated.Image
                source={SPLASH_IMAGE}
                blurRadius={4}
                style={[
                  imageStyle,
                  {
                    opacity: value.interpolate({
                      inputRange: [0, 0.6, 1],
                      outputRange: [1, 0.5, 0],
                    }),
                  },
                ]}
              />
              <Animated.Image
                source={SPLASH_IMAGE}
                style={[
                  imageStyle,
                  {
                    opacity: value.interpolate({
                      inputRange: [0, 0.35, 1],
                      outputRange: [0, 0.4, 1],
                    }),
                  },
                ]}
              />
            </Animated.View>
          );
        })}
      </Animated.View>
    </Animated.View>
  );
}

function sourceImageStyle(piece: Piece): ImageStyle {
  return {
    position: "absolute",
    left: -piece.x * SCALE,
    top: -piece.y * SCALE,
    width: DISPLAY_WIDTH,
    height: DISPLAY_HEIGHT,
  };
}

const styles = StyleSheet.create({
  container: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: SPLASH_BACKGROUND,
  },
  mark: {
    width: DISPLAY_WIDTH,
    height: DISPLAY_HEIGHT,
  },
  piece: {
    position: "absolute",
    overflow: "hidden",
  },
});
