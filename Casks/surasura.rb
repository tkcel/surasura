cask "surasura" do
  version "0.9.3"

  sha256 arm:   "2cb2f7a25f13a821069bd15c5dfaecdae91bcbc2effe4b98626e7a1e4606a20e",
         intel: "6c11b51ea3a60de0dc1ff4b3b7e346f14621df3e5b5ec1dd7f6faf843d0ee750"

  arch arm: "arm64", intel: "x64"

  url "https://github.com/tkcel/surasura/releases/download/v#{version}/surasura-#{version}-#{arch}.dmg"
  name "surasura"
  desc "AI-powered voice input desktop app using OpenAI Whisper and GPT"
  homepage "https://www.sura2.net"

  depends_on macos: ">= :catalina"

  app "surasura.app"

  zap trash: [
    "~/Library/Application Support/surasura",
    "~/Library/Preferences/com.surasura.desktop.plist",
  ]
end
