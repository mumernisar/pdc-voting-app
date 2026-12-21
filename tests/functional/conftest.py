"""PDC project addition: Selenium fixtures for the functional test stage.

Environment:
  VOTE_URL, RESULT_URL  base URLs of the vote and result apps as seen *from the browser*
  SELENIUM_URL          Selenium Grid / standalone endpoint
  SCREENSHOT_DIR        where failure screenshots are written (archived by Jenkins)
"""
import base64
import os
import re
from pathlib import Path

import pytest
from selenium import webdriver

VOTE_URL = os.getenv("VOTE_URL", "http://vote").rstrip("/")
RESULT_URL = os.getenv("RESULT_URL", "http://result").rstrip("/")
SELENIUM_URL = os.getenv("SELENIUM_URL", "http://selenium:4444/wd/hub")
REPO_ROOT = Path(__file__).resolve().parents[2]
SCREENSHOT_DIR = Path(os.getenv("SCREENSHOT_DIR", REPO_ROOT / "reports" / "screenshots"))
OPTION_A = os.getenv("OPTION_A", "Tom")
OPTION_B = os.getenv("OPTION_B", "Jerry")


@pytest.fixture()
def driver():
    options = webdriver.ChromeOptions()
    options.add_argument("--headless=new")
    options.add_argument("--window-size=1366,900")
    options.add_argument("--no-sandbox")
    options.add_argument("--disable-dev-shm-usage")
    drv = webdriver.Remote(command_executor=SELENIUM_URL, options=options)
    drv.implicitly_wait(0)
    yield drv
    drv.quit()


@pytest.hookimpl(hookwrapper=True)
def pytest_runtest_makereport(item, call):
    """On a failed test, save a browser screenshot to SCREENSHOT_DIR and embed it
    in the pytest-html report."""
    outcome = yield
    report = outcome.get_result()
    if report.when != "call" or not report.failed:
        return
    drv = item.funcargs.get("driver")
    if drv is None:
        return
    SCREENSHOT_DIR.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^A-Za-z0-9_.-]+", "_", item.nodeid.split("::")[-1])
    path = SCREENSHOT_DIR / f"{name}.png"
    try:
        drv.save_screenshot(str(path))
    except Exception as exc:  # noqa: BLE001 - never hide the real failure
        report.sections.append(("screenshot", f"could not capture screenshot: {exc}"))
        return
    report.sections.append(("screenshot", f"saved {path} (url: {drv.current_url})"))
    html = item.config.pluginmanager.getplugin("html")
    if html is not None:
        extras = getattr(report, "extras", [])
        extras.append(html.extras.png(base64.b64encode(path.read_bytes()).decode()))
        report.extras = extras


def pytest_configure(config):
    config.addinivalue_line("markers", "smoke: quick checks re-run against the Kubernetes deployment")
