if (action === "check_sub") {
      const tgId = String(body.tgId || "").trim();
      if (!tgId) {
        return NextResponse.json({ isSubscribed: false, error: "Missing tgId" }, { status: 400 });
      }

      const token = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
      const envChannel = (process.env.TELEGRAM_CHANNEL_ID || "").trim();

      // Firestore settings/global ထဲက channelLink ကိုပါ ယူစစ်မည်
      const sysSnap = await adminDb.collection("settings").doc("global").get();
      const savedLink = String(sysSnap.data()?.channelLink || "").trim();

      const targets: string[] = [];
      if (envChannel) targets.push(envChannel);

      if (savedLink && !savedLink.includes("/+")) {
        const extracted = savedLink
          .replace(/^https?:\/\/(t\.me|telegram\.me)\/(s\/)?/i, "")
          .replace(/^@/, "")
          .split("/")[0]
          .split("?")[0]
          .trim();
        if (extracted) {
          const atName = `@${extracted}`;
          if (!targets.includes(atName)) targets.push(atName);
        }
      }

      if (!targets.length) {
        return NextResponse.json({
          isSubscribed: false,
          error: "Channel ID မသတ်မှတ်ရသေးပါ။",
        });
      }

      let lastError = "";
      for (const chatId of targets) {
        const url = `https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(
          chatId
        )}&user_id=${encodeURIComponent(tgId)}`;
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();

        if (data.ok && data.result) {
          const status = data.result.status;
          const isMember = ["creator", "administrator", "member", "restricted"].includes(status);
          if (isMember) {
            return NextResponse.json({ isSubscribed: true, status });
          }
          lastError = `Status: ${status}`;
        } else {
          lastError = data.description || "Check failed";
        }
      }

      return NextResponse.json({ isSubscribed: false, error: lastError });
    }
