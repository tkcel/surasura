cask "surasura" do
  version "0.9.4"

  sha256 arm:   "4d1b8c0983e738b5a9298bfde98d80f1cf73d3ca76e906db89225cc09ae58c67",
         intel: "0b9614bff9deeb4679f3cf81b6ed11201c63a3e1dc3284894573c497a8d0c27b"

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
