import { pathToFileURL } from "node:url";

export function formula(version, sha256) {
  if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error(`bad version: ${version}`);
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`bad sha256: ${sha256}`);
  return `class ZaloTui < Formula
  desc "Terminal client for Zalo personal accounts"
  homepage "https://github.com/paulcoding810/zalo-tui"
  url "https://registry.npmjs.org/zalo-tui/-/zalo-tui-${version}.tgz"
  sha256 "${sha256}"
  license "MIT"

  depends_on "node"

  def install
    system "npm", "install", *std_npm_args
    bin.install_symlink Dir["#{libexec}/bin/*"]
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/zalo-tui --version")
  end
end
`;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [version, sha256] = process.argv.slice(2);
  process.stdout.write(formula(version, sha256));
}
