cask "surasura" do
  version "0.9.5"

  sha256 arm:   "d88984b7e63e5a218df0dc612b597e06aecae2467dddab1a2efe9e5f4e922d83",
         intel: "c842858ec4425b82d947bf17ff8776341ae37c9b5d46a9f5e41a4a727d23339e"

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
