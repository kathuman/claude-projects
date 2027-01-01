import XCTest

/// Loads the live directory, plays real stations, leaves the app, and comes back. ios-smoke.sh reads the rest from the app's log.
final class RadioTests: XCTestCase {
    private let app = XCUIApplication()

    private func picture(_ name: String) { let a = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); a.name = name; a.lifetime = .keepAlways; add(a) }
    private func text(_ part: String) -> XCUIElement { app.webViews.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS[c] %@ OR value CONTAINS[c] %@", part, part)).firstMatch }

    func testPlaysAndKeepsPlaying() {
        continueAfterFailure = false
        app.launchEnvironment["RADIO_TEST_NEXT"] = "1"
        app.launch()
        XCTAssertTrue(text("stations on the map").waitForExistence(timeout: 120), "the directory did not load")
        picture("1-start")
        app.webViews.buttons["More player controls"].tap()
        let random = app.webViews.buttons["Play a random station"]
        XCTAssertTrue(random.waitForExistence(timeout: 10))
        var live = false
        for _ in 0..<10 where !live { random.tap(); live = text("On air from").waitForExistence(timeout: 17) }
        picture("2-playing")
        XCTAssertTrue(live, "none of ten stations played")
        XCTAssertFalse(text("This browser cannot").exists)

        app.webViews.buttons["Updates"].tap()
        XCTAssertTrue(text("version").waitForExistence(timeout: 20)); sleep(4); picture("3-updates")
        app.webViews.buttons["Close"].firstMatch.tap()
        app.webViews.buttons["Choose a speaker"].firstMatch.tap(); sleep(1); picture("4-speakers")
        app.webViews.buttons["Close"].firstMatch.tap()

        XCUIDevice.shared.press(.home); sleep(50)                       // the app presses "next" for itself after 25 seconds
        app.activate(); sleep(3); picture("5-back")
        XCTAssertEqual(app.state, .runningForeground)
    }
}
