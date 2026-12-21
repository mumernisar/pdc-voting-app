"""PDC project addition: end-to-end user workflows of the voting app (Selenium).

The smoke subset is safe to run against a long-lived deployment: it never
assumes an empty database, it only checks that counts go up.
"""
import re
import time

import pytest
from selenium.common.exceptions import NoSuchElementException, StaleElementReferenceException
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

from conftest import OPTION_A, OPTION_B, RESULT_URL, VOTE_URL

WAIT = 20


def wait(driver, timeout=WAIT):
    # The vote page reloads after every POST, so elements can go stale mid-check.
    return WebDriverWait(driver, timeout, poll_frequency=0.25,
                         ignored_exceptions=(StaleElementReferenceException, NoSuchElementException))


def text_of(driver, element_id):
    """DOM text, independent of CSS text-transform (the app upper-cases labels)."""
    return driver.find_element(By.ID, element_id).get_attribute("textContent").strip()


def result_total(driver):
    """Total shown on the result page: 'No votes yet', '1 vote' or 'N votes'."""
    text = driver.find_element(By.ID, "result").text
    match = re.search(r"(\d+)\s+votes?", text)
    return int(match.group(1)) if match else 0


def open_result_page(driver):
    driver.get(RESULT_URL)
    # Angular replaces the {{optionA}} placeholder once /options has loaded.
    wait(driver).until(lambda d: text_of(d, "label-a") == OPTION_A)
    time.sleep(1.5)  # let at least one socket.io "scores" message arrive
    return result_total(driver)


def cast_vote(driver, choice):
    driver.get(VOTE_URL)
    wait(driver).until(EC.element_to_be_clickable((By.ID, choice))).click()
    # Upstream marks the chosen button as disabled after the POST round trip.
    wait(driver).until(lambda d: d.find_element(By.ID, choice).get_attribute("disabled"))


@pytest.mark.smoke
def test_vote_page_shows_both_configured_options(driver):
    driver.get(VOTE_URL)
    assert driver.title == f"{OPTION_A} vs {OPTION_B}!"
    assert text_of(driver, "a") == OPTION_A
    assert text_of(driver, "b") == OPTION_B


@pytest.mark.smoke
def test_footer_shows_roll_number_on_both_pages(driver):
    driver.get(VOTE_URL)
    assert "FA23-BSE-118" in driver.find_element(By.ID, "pdc-footer").text  # .text = visible text
    open_result_page(driver)
    assert "FA23-BSE-118" in driver.find_element(By.ID, "pdc-footer").text


def test_voting_for_a_marks_it_selected(driver):
    cast_vote(driver, "a")
    # INTENTIONAL FAILURE (R5d/e evidence): expects option B to be selected after voting for A.
    assert driver.find_element(By.ID, "b").get_attribute("disabled"), "INTENTIONAL: expected B to be marked selected"


def test_changing_vote_to_b_moves_the_selection(driver):
    cast_vote(driver, "a")
    cast_vote(driver, "b")  # same browser, same voter_id cookie
    assert driver.find_element(By.ID, "b").get_attribute("disabled")
    assert not driver.find_element(By.ID, "a").get_attribute("disabled")


def test_changed_vote_is_counted_once(driver):
    before = open_result_page(driver)
    driver.delete_all_cookies()
    cast_vote(driver, "a")
    cast_vote(driver, "b")
    driver.get(RESULT_URL)
    wait(driver).until(lambda d: text_of(d, "label-a") == OPTION_A)
    # One voter, two clicks: the worker updates the row, so the total grows by exactly one.
    wait(driver, 30).until(lambda d: result_total(d) == before + 1)
    time.sleep(2)
    assert result_total(driver) == before + 1


@pytest.mark.smoke
def test_result_page_updates_live_after_new_vote(driver):
    """Vote -> Redis -> worker -> Postgres -> result (socket.io), without reloading."""
    before = open_result_page(driver)
    result_window = driver.current_window_handle
    driver.switch_to.new_window("tab")
    driver.delete_all_cookies()  # a new voter
    cast_vote(driver, "a")
    driver.close()
    driver.switch_to.window(result_window)
    wait(driver, 30).until(lambda d: result_total(d) > before)
    assert result_total(driver) >= before + 1
