import {
  AudioLines,
  Cable,
  MessageCircle,
  Smartphone,
  Workflow,
} from "lucide-react";
export function Brand() {
  return (
    <div className="brand">
      <i>
        <AudioLines size={22} />
      </i>
      Vínculo
    </div>
  );
}
export function NetworkArt() {
  return (
    <div className="network-art" aria-hidden="true">
      <div className="orbit orbit-a" />
      <div className="orbit orbit-b" />
      <div className="orbit orbit-c" />
      <div className="hub">
        <AudioLines size={48} strokeWidth={1.5} />
      </div>
      <i className="sat sat-a">
        <Smartphone />
      </i>
      <i className="sat sat-b">
        <Cable />
      </i>
      <i className="sat sat-c">
        <MessageCircle />
      </i>
      <i className="sat sat-d">
        <Workflow />
      </i>
    </div>
  );
}
