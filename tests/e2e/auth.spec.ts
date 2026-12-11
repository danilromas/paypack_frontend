import { expect, test } from "@playwright/test"
import { loginViaUi, USERS } from "./helpers"

test("user signs in and reaches the dashboard", async ({ page }) => {
  await loginViaUi(page, USERS.demo)
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
})

// Regression: the landing page prefetches /dashboard links while signed out, and a client-side push
// after signing in replayed the cached redirect to /auth instead of opening the dashboard.
test("signing in from the landing page dialog opens the dashboard", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("banner").getByRole("button", { name: "Log in" }).click()
  const dialog = page.getByRole("dialog", { name: "Log in or sign up" })
  await dialog.getByLabel("Email").fill(USERS.demo.email)
  await dialog.getByLabel("Password").fill(USERS.demo.password)
  await dialog.getByRole("button", { name: "Log in" }).click()
  await expect(page).toHaveURL(/\/dashboard\/?$/)
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible()
})

test("signed-in users skip the sign-in page", async ({ page }) => {
  await loginViaUi(page, USERS.demo)
  await page.goto("/auth/")
  await expect(page).toHaveURL(/\/dashboard/)
})

test("wrong password is rejected", async ({ page }) => {
  await page.goto("/auth/")
  const form = page.getByRole("tabpanel")
  await form.getByLabel("Email").fill(USERS.demo.email)
  await form.getByLabel("Password").fill("not-the-password")
  await form.getByRole("button", { name: "Log in" }).click()
  await expect(form.getByText("Invalid email or password")).toBeVisible()
  await expect(page).toHaveURL(/\/auth/)
})

test("dashboard redirects anonymous visitors to sign-in", async ({ page }) => {
  await page.goto("/dashboard/")
  await expect(page).toHaveURL(/\/auth\/?\?redirect=/)
})

test("non-admins can't open the admin panel", async ({ page }) => {
  await loginViaUi(page, USERS.demo)
  await page.goto("/admin/users/")
  await expect(page).toHaveURL(/\/dashboard/)
})
