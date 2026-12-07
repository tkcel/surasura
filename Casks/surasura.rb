cask "surasura" do
  version "0.9.1"

  sha256 arm:   "07e6e5bd52fa733efaf5055c3f87d6fbfaced5c96e5c5c0269cf39370a9d9048",
         intel: "9730971e526318c8e97d43879cdfc7106f6f2345c927cdab7147da3b98d6d116"

  arch arm: "arm64", intel: "9730971e526318c8e97d43879cdfc7106f6f2345c927cdab7147da3b98d6d116"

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
