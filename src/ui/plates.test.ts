import { existsSync, readFileSync, statSync } from 'node:fs';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { RIGS } from './rigs';

/**
 * 背景底圖和 plates.json 要對得上。這裡擋三件事：
 * 1. 底圖的時刻跟它那場戲的燈組（rigs.yaml）一樣，那場戲在劇本裡確實指到同一組燈。
 * 2. 檔案都在，大小和 plates.json 一樣。
 * 3. 印好的圖沒有黃色，最暗處不比墨色 #141a2a 更暗（tools/print 印完會重量一次寫進來）。
 */
/** 墨色 #141a2a 的 L*；容許一點壓縮誤差。 */
const INK_L = 9.43,
  SLACK = 2;
type Plate = {
  id: string;
  scene: string;
  rig: string;
  date: string;
  files: Record<string, { file: string; bytes: number }>;
  variants?: {
    when: { step: number; option: number } | { from: number };
    files: Record<string, { file: string; bytes: number }>;
  }[];
  floor_L: Record<string, number>;
  yellow_final_violations: Record<string, number>;
};
type Node = Record<string, unknown>;

const dir = new URL('./plates/', import.meta.url);
const { plates } = JSON.parse(readFileSync(new URL('plates.json', dir), 'utf8')) as {
  plates: Plate[];
};
const episodes: Record<string, Node[]> = Object.fromEntries(
  ['ep1', 'ep2'].map((ep) => [
    ep,
    (
      parse(readFileSync(new URL(`../content/${ep}.yaml`, import.meta.url), 'utf8')) as {
        scenes: Node[];
      }
    ).scenes,
  ]),
);

describe('背景底圖', () => {
  it('至少有一張，id 不重複', () => {
    expect(plates.length).toBeGreaterThan(0);
    expect(new Set(plates.map((p) => p.id)).size).toBe(plates.length);
  });

  for (const p of plates) {
    describe(p.id, () => {
      it('燈組存在，時刻跟燈組一樣', () => {
        const rig = RIGS[p.rig];
        expect(rig, `rigs.yaml 沒有 ${p.rig}`).toBeTruthy();
        expect(p.date.slice(-5)).toBe(rig.time);
      });

      it('那場戲指到同一組燈', () => {
        const [ep, id] = p.scene.split(':');
        const scene = (episodes[ep] ?? []).find((s) => s.id === id);
        expect(scene, `${p.scene} 不在劇本裡`).toBeTruthy();
        // 手機戲（冷開場）的底圖屬於其中一格：那一格的 rig 要一樣。
        // 桌面的事務所回報（jobs）各有自己的地點和 rig：底圖屬於其中一則回報。
        const steps = (scene?.steps ?? []) as Node[];
        const jobs = (scene?.jobs ?? []) as Node[];
        // 聲請核准後對方反擊的那幾句（twist）也有自己的地點。
        const twists = ((scene?.motions ?? []) as { twist?: Node & { options?: Node[] } }[])
          .map((m) => m.twist)
          .flatMap((t) => [t, ...(t?.options ?? [])]);
        const rigs = [scene, ...steps, ...jobs, ...twists].map((n) => n?.rig);
        expect(rigs).toContain(p.rig);
      });

      it('檔案都在，大小和 manifest 一樣', () => {
        const all = [p.files, ...(p.variants ?? []).map((v) => v.files)];
        for (const { file, bytes } of all.flatMap((f) => Object.values(f))) {
          const url = new URL(file, dir);
          expect(existsSync(url), file).toBe(true);
          expect(statSync(url).size).toBe(bytes);
        }
      });

      it('印好的圖完全沒有黃，最暗處不比墨色更暗', () => {
        for (const k of Object.keys(p.files)) {
          expect(p.yellow_final_violations[k], k).toBe(0);
          expect(p.floor_L[k], k).toBeGreaterThanOrEqual(INK_L - SLACK);
        }
      });
    });
  }
});
