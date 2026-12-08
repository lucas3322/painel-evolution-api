import assert from "node:assert/strict";
import test from "node:test";
import { allowedPeer, jid } from "../lib/policy";
import { incoming } from "../lib/incoming";
const access = {
  scopes: ["ler_grupo", "ler_conversa"],
  peers: ["120363123456789@g.us", "5511999999999@s.whatsapp.net"],
  invites: [],
};
test("normaliza telefone e mantém o identificador do grupo", () => {
  assert.equal(
    allowedPeer(access, "ler_conversa", "+5511999999999"),
    access.peers[1],
  );
  assert.equal(
    allowedPeer(access, "ler_grupo", access.peers[0]),
    access.peers[0],
  );
  assert.equal(jid("123456789@lid"), "123456789@lid");
});
test("bloqueia escopo, destinatário e tipo incompatíveis", () => {
  assert.throws(() => allowedPeer(access, "responder_grupo", access.peers[0]));
  assert.throws(() => allowedPeer(access, "ler_grupo", access.peers[1]));
  assert.throws(() => allowedPeer(access, "ler_conversa", "+5511888888888"));
  assert.throws(() => jid("status@broadcast"));
});
test("preserva autor, direção e timestamp de mensagem recebida em grupo", () => {
  const item = incoming("um", {
    key: {
      id: "abc",
      remoteJid: access.peers[0],
      participant: access.peers[1],
      fromMe: false,
    },
    message: { extendedTextMessage: { text: "Olá!" } },
    messageTimestamp: 1700000000,
  });
  assert.equal(item?.body, "Olá!");
  assert.equal(item.sender, access.peers[1]);
  assert.equal(item.outgoing, false);
  assert.equal(item.sentAt.toISOString(), "2023-11-14T22:13:20.000Z");
});
test("ignora evento sem destinatário válido e representa mídia por legenda", () => {
  assert.equal(incoming("um", {}), null);
  assert.equal(
    incoming("um", {
      key: { id: "x", remoteJid: access.peers[1] },
      message: { imageMessage: { caption: "Recibo" } },
    })?.body,
    "Recibo",
  );
});
