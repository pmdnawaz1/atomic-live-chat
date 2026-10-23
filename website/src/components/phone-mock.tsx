"use client";

import { ArrowUp, Globe, Menu, SquarePen } from "lucide-react";

import { Mascot } from "./mascot";
import { WorkingLine } from "./working-line";

/** The app's chat screen, drawn in HTML so it never goes stale like a screenshot. */
export function PhoneMock() {
  return (
    <div
      role="img"
      aria-label="The app answering a question about the height of the Eiffel Tower, with sources"
      className="mx-auto aspect-[9/18.5] w-full max-w-[320px] rounded-[44px] bg-[#0d0d0d] p-3 shadow-2xl ring-2 ring-[#2a2a2a]"
    >
      <div className="flex h-full flex-col overflow-hidden rounded-[34px] bg-[#212121] text-[13px] leading-relaxed text-[#ececec]">
        <div className="flex items-center justify-between px-4 pt-5 pb-2">
          <Menu className="size-4 text-[#b4b4b4]" aria-hidden />
          <div className="flex items-center gap-1.5 text-center">
            <Mascot className="size-5" />
            <div>
              <div className="font-semibold">General Assistant</div>
              <div className="text-[11px] text-[#8f8f8f]">LFM2.5 1.2B</div>
            </div>
          </div>
          <SquarePen className="size-4 text-[#b4b4b4]" aria-hidden />
        </div>

        <div className="flex flex-1 flex-col gap-3 px-4 py-2">
          <div className="max-w-[82%] self-end rounded-[18px] bg-[#303030] px-3 py-2">
            how tall is the eiffel tower?
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#b4b4b4]">
            <WorkingLine />
          </div>
          <div>
            <p className="mb-2">
              The Eiffel Tower is <b className="text-white">330 metres tall</b> including its antennas [2].
            </p>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <b className="text-white">Completed</b> · 1889, Paris [1]
              </li>
              <li>
                <b className="text-white">Without antennas</b> · 300 m [2]
              </li>
              <li>
                <b className="text-white">Top floor</b> · 276 m up [1]
              </li>
            </ul>
            <div className="mt-2 flex gap-1.5 text-[11px]">
              <span className="rounded-lg bg-[#303030] px-2 py-0.5">1 toureiffel.paris</span>
              <span className="rounded-lg bg-[#303030] px-2 py-0.5">2 britannica.com</span>
            </div>
          </div>
        </div>

        <div className="m-2.5 flex items-center gap-2 rounded-[22px] bg-[#303030] px-3 py-2.5 text-[#8f8f8f]">
          Ask anything
          <span className="ml-auto rounded-xl bg-[#48aaff]/15 px-2 py-0.5 text-[11px] text-[#48aaff]">Search</span>
          <span className="grid size-7 place-items-center rounded-full bg-white text-[#0d0d0d]">
            <ArrowUp className="size-4" aria-hidden />
          </span>
        </div>
      </div>
    </div>
  );
}
