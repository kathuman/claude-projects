import XCTest

/// Loads the live directory, plays real stations, leaves the app, and comes back. ios-smoke.sh reads the rest from the app's log.
final class RadioTests: XCTestCase {
    private let app = XCUIApplication()

    private func picture(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func text(_ part: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@", part, part)).firstMatch }

    /// By label, in any case: WebKit reports text as the style sheet shows it, in capitals, and a button that stays pressed is a switch.
    private func press(_ label: String) {
        let b = app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@", label)).firstMatch
        if !b.waitForExistence(timeout: 10) { print("buttons on the screen: \(app.webViews.buttons.allElementsBoundByIndex.map(\.label))") }
        b.tap()
    }

    func testPlaysAndKeepsPlaying() {
        continueAfterFailure = false
        app.launchEnvironment["RADIO_TEST_NEXT"] = "1"
        app.launch()
        XCTAssertTrue(text("stations on the map").waitForExistence(timeout: 120), "the directory did not load")
        picture("1-start")
        let random = app.webViews.buttons["Play a random station"]
        for _ in 0..<3 where !random.exists {                           // a press can get lost while the list is being built
            let more = app.webViews.buttons["More player controls"]
            if more.waitForExistence(timeout: 10) { more.tap() }
            _ = random.waitForExistence(timeout: 10)
        }
        picture("1b-player")
        XCTAssertTrue(random.exists, "the player did not open")
        var live = false
        for _ in 0..<10 where !live { random.tap(); live = text("On air from").waitForExistence(timeout: 17) }
        picture("2-playing")
        XCTAssertTrue(live, "none of ten stations played")
        XCTAssertFalse(text("This browser cannot").exists)

        press("Updates")
        sleep(8); picture("3-updates")
        let answer = app.webViews.staticTexts.matching(NSPredicate(format: "label CONTAINS[c] 'newest version' OR label CONTAINS[c] 'is out' OR label CONTAINS[c] 'GitHub'")).firstMatch
        print("updates: \(answer.exists ? answer.label : "no answer")")
        press("Close")
        press("Choose a speaker"); XCTAssertTrue(text("AirPlay and Bluetooth").waitForExistence(timeout: 5)); picture("4-speakers")
        press("Close")

        XCUIDevice.shared.press(.home); sleep(50)                       // the app presses "next" for itself after 25 seconds
        app.activate(); sleep(3); picture("5-back")
        XCTAssertTrue(app.wait(for: .runningForeground, timeout: 30), "the app did not come back")
    }
}
