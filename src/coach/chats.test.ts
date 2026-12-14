// A delete takes the chat on screen with it when it names that chat, or when every chat goes.
import { expect, it } from "vitest";
import { deleteTakes } from "./chats";

it("drops the chat on screen when it, or every chat, is deleted", () => {
  expect(deleteTakes("chat-aaaa1111", "chat-aaaa1111")).toBe(true);
  expect(deleteTakes("chat-aaaa1111", null)).toBe(true);
  expect(deleteTakes("chat-aaaa1111", "chat-bbbb2222")).toBe(false);
});
