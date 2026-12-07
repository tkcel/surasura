cask "surasura" do
  version "0.9.2"

  sha256 arm:   "d7ba8670030b65c612fb03c0c04e441fc1ec04f67170bb5f68d5d528f764293f",
         intel: "5ac638617bc39ff5e01b24abdfe17ee4a6505bf63f20a184dc9c412f0ffd323c"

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
