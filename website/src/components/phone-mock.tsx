import { ArrowUp, Globe, Menu, SquarePen } from "lucide-react";

/** The app's chat screen, drawn in HTML so it never goes stale like a screenshot. */
export function PhoneMock() {
  return (
    <div
      role="img"
      aria-label="The app answering a question about the iPhone 17 price in India, with sources"
      className="mx-auto aspect-[9/18.5] w-full max-w-[320px] rounded-[44px] bg-[#0d0d0d] p-3 shadow-2xl ring-2 ring-[#2a2a2a] transition-all duration-300 hover:scale-[1.02] hover:shadow-primary/10"
    >
      <div className="flex h-full flex-col overflow-hidden rounded-[34px] bg-[#212121] text-[13px] leading-relaxed text-[#ececec]">
        <div className="flex items-center justify-between px-4 pt-5 pb-2">
          <Menu className="size-4 text-[#b4b4b4]" aria-hidden />
          <div className="text-center">
            <div className="font-semibold">General Assistant</div>
            <div className="text-[11px] text-[#8f8f8f]">LFM2.5 1.2B</div>
          </div>
          <SquarePen className="size-4 text-[#b4b4b4]" aria-hidden />
        </div>

        <div className="flex flex-1 flex-col gap-3 px-4 py-2">
          <div className="max-w-[82%] self-end rounded-[18px] bg-[#303030] px-3 py-2">
            iphone 17 price in india?
          </div>
          <div className="flex items-center gap-1.5 text-xs text-[#b4b4b4]">
            <Globe className="size-3.5" aria-hidden /> Searched the web
          </div>
          <div>
            <p className="mb-2">
              The iPhone 17 starts at <b className="text-white">₹82,900</b> for 256&nbsp;GB [2].
            </p>
            <ul className="list-disc space-y-1 pl-4">
              <li>
                <b className="text-white">512&nbsp;GB</b> · ₹1,02,900 [2]
              </li>
              <li>
                <b className="text-white">17 Pro</b> · from ₹1,34,900 [2]
              </li>
              <li>
                <b className="text-white">Colours</b> · Lavender, Sage, Mist Blue, White, Black [1]
                <span
                  className="ml-1.5 inline-block size-2 rounded-full bg-emerald-400 align-middle animate-cursor"
                  title="Streaming locally"
                  aria-hidden="true"
                />
              </li>
            </ul>
            <div className="mt-2.5 flex gap-1.5 text-[11px]">
              <span className="rounded-lg bg-[#303030] px-2 py-0.5 text-[#b4b4b4]">1 apple.com</span>
              <span className="rounded-lg bg-[#303030] px-2 py-0.5 text-[#b4b4b4]">2 croma.com</span>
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
