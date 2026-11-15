import { describe, expect, it, vi } from "vitest"
import { frameQueue } from "./frame-queue"

describe("frames load a few at a time", () => {
  it("starts at most the limit, and the next one when a frame is done", () => {
    const take = frameQueue(2, 60_000)
    const started: number[] = []
    const releases = [0, 1, 2, 3].map((i) => take(() => started.push(i)))
    expect(started).toEqual([0, 1])
    expect(take.busy()).toBe(4)
    releases[0]()
    expect(started).toEqual([0, 1, 2])
    releases[1]()
    releases[2]()
    expect(started).toEqual([0, 1, 2, 3])
  })
  it("a frame that leaves the line before its turn never starts, and takes no one's place", () => {
    const take = frameQueue(1, 60_000)
    const started: string[] = []
    const a = take(() => started.push("a"))
    const b = take(() => started.push("b"))
    take(() => started.push("c"))
    b()
    a()
    expect(started).toEqual(["a", "c"])
  })
  it("a frame that never reports gives its turn back after a while", () => {
    vi.useFakeTimers()
    const take = frameQueue(1, 1000)
    const started: string[] = []
    take(() => started.push("stuck"))
    take(() => started.push("next"))
    vi.advanceTimersByTime(1001)
    expect(started).toEqual(["stuck", "next"])
    vi.useRealTimers()
  })
})
