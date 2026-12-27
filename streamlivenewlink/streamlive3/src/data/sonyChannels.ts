import { Channel } from "../types";
import { processFancodeUrl } from "../channelService";

export const SONY_PLAYER_BASE = "";
export const SONY_PROXY_PREFIX = "";

export function isSonySportsChannel(_channel?: Partial<Channel> | null): boolean {
  return false;
}

function _legacyIsSonySportsChannel(channel?: Partial<Channel> | null): boolean {
  if (!channel) return false;
  const id = String(channel.id || "").toLowerCase();
  const grp = String(channel.group || "").toLowerCase();
  const cat = String(channel.category || "").toLowerCase();
  const src = String((channel as any)?.source || "").toLowerCase();

  // Strictly exclude all other sections so proxy link is NEVER used outside FC, Sony Liv, and Sony Sports
  if (
    (channel as any)?.is_stb === true ||
    src === "gio" ||
    src === "iptv" ||
    src === "jiostb" ||
    src === "sportslink" ||
    src === "sports link" ||
    src === "sports_link" ||
    src === "biggboss" ||
    src === "hotstar" ||
    src === "zee5" ||
    src === "nelen" ||
    src === "star" ||
    src === "primevideo" ||
    src === "tntsports" ||
    src === "tnt" ||
    src === "willowmatch" ||
    src === "tapmad" ||
    src === "ott" ||
    src === "tamil-local" ||
    src === "streamlive" ||
    src === "sonyliv" ||
    src === "sliv" ||
    id.startsWith("sonyliv-") ||
    id.startsWith("sliv-") ||
    grp === "sony liv" ||
    cat === "sony liv" ||
    grp === "sonyliv" ||
    cat === "sonyliv" ||
    id.startsWith("gio-") ||
    id.startsWith("iptv-") ||
    id.startsWith("jiostb-") ||
    id.startsWith("sportslink-") ||
    id.startsWith("biggboss-") ||
    id.startsWith("hotstar-") ||
    id.startsWith("zee5-") ||
    id.startsWith("nelen-") ||
    id.startsWith("star-") ||
    id.startsWith("prime-") ||
    id.startsWith("tnt-") ||
    id.startsWith("willow-") ||
    id.startsWith("willowmatch-") ||
    id.startsWith("tapmad-") ||
    id.startsWith("ott-") ||
    id.startsWith("tamil-local-") ||
    id.startsWith("akashgo-") ||
    id.startsWith("jayamott-") ||
    id.startsWith("fm-") ||
    id.startsWith("streamlive-") ||
    grp === "gio" ||
    cat === "gio" ||
    grp === "iptv" ||
    cat === "iptv" ||
    grp === "jio stb" ||
    cat === "jio stb" ||
    grp === "jiostb" ||
    cat === "jiostb" ||
    grp === "sports link" ||
    cat === "sports link" ||
    grp === "sportslink" ||
    cat === "sportslink" ||
    grp === "bb live" ||
    cat === "bb live" ||
    grp.includes("bigg boss") ||
    cat.includes("bigg boss") ||
    grp === "hotstar" ||
    cat === "hotstar" ||
    grp === "zee5" ||
    cat === "zee5" ||
    grp === "nelen" ||
    cat === "nelen" ||
    grp === "star" ||
    cat === "star" ||
    grp === "prime video" ||
    cat === "prime video" ||
    grp === "sonyliv x prime" ||
    cat === "sonyliv x prime" ||
    grp === "tnt sports" ||
    cat === "tnt sports" ||
    grp === "willow match" ||
    cat === "willow match" ||
    grp === "tapmad" ||
    cat === "tapmad" ||
    grp === "ott" ||
    cat === "ott" ||
    grp === "tamil local" ||
    cat === "tamil local" ||
    grp === "fm radio" ||
    cat === "fm radio" ||
    grp === "streamlive" ||
    cat === "streamlive"
  ) {
    return false;
  }

  // Allow ONLY FanCode (FC), Sony LIV (Sony Liv), and Sony Sports (Sony / Sony Sports)
  const isFcSection =
    src === "fc" ||
    src === "fancode" ||
    id.startsWith("fc-") ||
    id.startsWith("fancode-") ||
    grp === "fc" ||
    cat === "fc" ||
    grp === "fancode" ||
    cat === "fancode";

  const isSonyLivSection =
    src === "sonyliv" ||
    src === "sliv" ||
    id.startsWith("sonyliv-") ||
    id.startsWith("sliv-") ||
    grp === "sony liv" ||
    cat === "sony liv" ||
    grp === "sonyliv" ||
    cat === "sonyliv";

  const streamUrlLower = String(channel.stream_url || channel.url || "").toLowerCase();
  const isSonySection =
    !streamUrlLower.includes(".mpd") &&
    (
      src === "sony" ||
      src === "sonysports" ||
      src === "sonysportsliv" ||
      id.startsWith("sony-") ||
      grp === "sony sports liv" ||
      cat === "sony sports liv" ||
      grp === "sony sports" ||
      cat === "sony sports" ||
      grp === "sony" ||
      cat === "sony"
    );

  return isFcSection || isSonySection;
}

export function getSonyPlayerUrl(channel?: Partial<Channel> | null): string {
  if (!channel) return "";
  let streamUrl = (channel.url || channel.stream_url || "").trim();
  if (!streamUrl) return "";

  if (!isSonySportsChannel(channel)) {
    return streamUrl;
  }

  const grp = String(channel.group || "").toLowerCase();
  const cat = String(channel.category || "").toLowerCase();
  const id = String(channel.id || "").toLowerCase();
  const src = String((channel as any)?.source || "").toLowerCase();

  const isFc =
    src === "fc" ||
    src === "fancode" ||
    grp === "fc" ||
    cat === "fc" ||
    grp === "fancode" ||
    cat === "fancode" ||
    id.startsWith("fc-") ||
    id.startsWith("fancode-");

  if (isFc) {
    streamUrl = processFancodeUrl(streamUrl);
  }

  if (streamUrl.startsWith(SONY_PLAYER_BASE)) {
    return streamUrl;
  }

  if (channel.cookie) {
    const trimmedCookie = channel.cookie.trim();
    const isHdntl = trimmedCookie.startsWith("hdntl=");
    const isHdnea = trimmedCookie.startsWith("hdnea=") || trimmedCookie.startsWith("__hdnea__=");
    if (isHdntl && !streamUrl.includes("hdntl=")) {
      const sep = streamUrl.includes("?") ? "&" : "?";
      streamUrl = `${streamUrl}${sep}${trimmedCookie}`;
    } else if (!isFc && !isHdntl && !streamUrl.includes("hdnea=")) {
      const sep = streamUrl.includes("?") ? "&" : "?";
      const cVal = isHdnea ? trimmedCookie : `hdnea=${trimmedCookie}`;
      streamUrl = `${streamUrl}${sep}${cVal}`;
    }
  }

  if (streamUrl.startsWith(SONY_PROXY_PREFIX) && SONY_PROXY_PREFIX) {
    return SONY_PLAYER_BASE + streamUrl;
  }

  return streamUrl;
}

// No hardcoded/background Sony channels — Sony Sports is always fetched live from SONY_M3U_URL
export const DEFAULT_SONY_CHANNELS: Channel[] = [];

