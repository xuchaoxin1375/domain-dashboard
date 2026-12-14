import dns from "node:dns";

// 部分 Windows/家庭网络会返回不可达的 IPv6 地址，undici 默认按系统顺序连接会超时。
// 优先 IPv4；只有 AAAA 记录时仍会回退 IPv6。
dns.setDefaultResultOrder("ipv4first");
