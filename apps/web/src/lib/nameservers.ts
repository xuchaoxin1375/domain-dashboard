const NAMESERVER_FQDN =
  /^(?=.{1,253}$)(?!-)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export interface NameserverValidation {
  values: string[];
  errors: Record<number, string>;
  general: string;
}

export function validateTargetNameservers(targets: string[], max = 6): NameserverValidation {
  const errors: Record<number, string> = {};
  const values: string[] = [];
  const seen = new Set<string>();
  targets.forEach((raw, index) => {
    const value = raw.trim().toLowerCase().replace(/\.$/, "");
    if (!value) {
      errors[index] = "请填写名称服务器。";
      return;
    }
    if (!NAMESERVER_FQDN.test(value)) {
      errors[index] = "请输入合法 FQDN，例如 ns1.example.com；不接受 IP。";
      return;
    }
    if (seen.has(value)) {
      errors[index] = "名称服务器不能重复。";
      return;
    }
    seen.add(value);
    values.push(value);
  });
  if (values.length < 2) return { values, errors, general: "至少需要 2 个合法名称服务器。" };
  if (values.length > max) return { values, errors, general: `最多允许 ${max} 个名称服务器。` };
  return { values, errors, general: "" };
}
