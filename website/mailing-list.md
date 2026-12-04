# The mailing list: words and settings for Mailchimp (19.11)

**Not a page on the site.** These are the words for Mailchimp's own sign-up page and emails, and the settings that keep the site's promises (decisions 0079 and 0082). The owner sets them up in Mailchimp before the first sign-up. The site only links to the sign-up page and never embeds the form.

## 1. The list

**One audience,** "StoryStage", with one group of three choices that people tick when they sign up (Audience › Manage contacts › Groups, shown on the form as tick boxes):

| Choice on the form | What they get |
|---|---|
| **News about StoryStage** | News when there's something to say: a release, a new story starter, something for teachers |
| **Tell me when it's out** | One email when StoryStage can be downloaded, and one for each new device it comes to |
| **Join the pilot (schools and clubs)** | An email about the pilot, which starts in schools in 2027, and how to take part |

**Fields:** only **Email address** (required) and **First name** (optional). Delete Mailchimp's other default fields (last name, address, phone number, birthday). We don't ask for the school's name on the form. The pilot email asks schools to reply with it.

## 2. The sign-up page (Audience › Signup forms › Form builder › Signup form)

**Heading:** Get StoryStage news

**Text above the form:**

> Sign up for news about StoryStage, the free app where children aged 6 to 13 plan a film, code it in 3D and screen it. Signing up is for adults: parents, carers, teachers and anyone who runs a club. If you're under 18, please ask an adult to sign up instead.

**Field labels:**
- Email address
- First name (optional)
- What would you like? (tick at least one)

**A required tick box**, added as a checkbox field and set to required:

> I'm 18 or over.

**Consent text**, below the tick boxes:

> We'll use your email address only to send you what you ticked. We sign you up only after you confirm by email, and you can leave at any time from the link in any email we send. Our emails don't track whether you open them or which links you click. Mailchimp keeps the list for us in the United States. See our privacy notice: storystage.org/privacy-policy/

**Button:** Sign up

**At the foot of the page:** "StoryStage is a not-for-profit initiative of Sensonido Limited." (Mailchimp adds the address from the audience's settings.)

## 3. After pressing Sign up (Signup "thank you" page)

**Heading:** Almost done: check your email

> We've sent you an email. Press the button in it to confirm, and you're on the list. If it hasn't come in a few minutes, look in your junk or spam folder. If you didn't mean to sign up, ignore the email and we won't add you.

## 4. The confirmation email (Opt-in confirmation email)

**Subject:** Please confirm: StoryStage news

> Hello,
>
> Someone, we hope you, asked to sign up for news about StoryStage with this email address.
>
> To confirm, press the button below.
>
> **Button:** Yes, sign me up
>
> If it wasn't you, or you've changed your mind, ignore this email and we won't add you.
>
> StoryStage

## 5. After confirming (Confirmation "thank you" page)

**Heading:** You're on the list

> Thank you. We'll email you only with what you ticked. You can leave at any time from the link at the bottom of any email we send.
>
> While you're waiting, see how StoryStage works: storystage.org/how-it-works/

**[Open: the How it works page's final address, once it's built (19.9)]**

## 6. The welcome email (Final welcome email)

**Subject:** Welcome to StoryStage news

> Hello *|FNAME|*,
>
> Thank you for signing up.
>
> We'll email you only with what you ticked:
> - **News about StoryStage:** when there's something to say.
> - **Tell me when it's out:** when StoryStage can be downloaded for your devices.
> - **Join the pilot:** we'll write about the pilot before it starts in 2027. If you're signing up a school or club, reply to that email with its name and the ages of the learners.
>
> To change what you get, or to leave, use the links at the bottom of any email.
>
> StoryStage

If First name is empty, Mailchimp's merge tag default should be "there", so the email says "Hello there". Set it in Audience › Settings › Audience fields and merge tags.

## 7. Leaving (Unsubscribe pages and the goodbye email)

**Unsubscribe page text:**

> Leave StoryStage news? You won't get any more emails from us.

**After leaving:**

> You've left the list, and we won't email you again. We'll delete your details from it.

**Goodbye email:** switch it off (Audience › Settings › Audience name and defaults, untick "Send a final 'goodbye' email"). Someone who has left doesn't need another email.

## 8. The footer of every email (Content › Email templates)

> You're getting this because you signed up for StoryStage news at storystage.org.
> Change what you get · Leave the list
> StoryStage is a not-for-profit initiative of Sensonido Limited. Company registered in England number: 03929456. Registered office: 73 Redesdale Gardens, Isleworth, TW7 5JE.

## 9. The links on storystage.org

Each is a plain link to the hosted sign-up page, which opens on Mailchimp's site:

| Where | Link text |
|---|---|
| Download, until the files are out | Tell me when it's out |
| For schools › Join the pilot | Register your school's interest |
| The footer | Get our news |

All three go to the same page, where people tick what they want.

## 10. Settings to check before the first sign-up (0082)

- [ ] **Data processing terms:** accept Mailchimp's, and check the safeguard they rely on for UK data (the UK Extension to the EU–US Data Privacy Framework, or the UK's transfer addendum). Record the check in the DPIA's transfer section.
- [ ] **Double opt-in is on** (Audience › Settings › Audience name and defaults › "Enable double opt-in").
- [ ] **Open and click tracking is off,** for every campaign and every automated email, including the welcome email. If any kind of email won't let you switch tracking off, tell session D, because the privacy notice says our emails don't track.
- [ ] **Deleting people who leave:** Mailchimp keeps someone who unsubscribes in the audience, marked "unsubscribed". The privacy notice says we delete their details, so once a month, delete unsubscribed contacts permanently (Audience › All contacts › filter by Unsubscribed › Delete permanently).
- [ ] **No extra fields** beyond email and first name (section 1).
- [ ] **The "I'm 18 or over" tick box is required.**
- [ ] **Mailchimp's own extras are off:** social profiles, contact insights such as predicted age or location, and e-commerce tracking.
- [ ] **The sign-up page's link** goes into the site as a plain link, never as Mailchimp's embedded form or pop-up.
- [ ] **A test:** sign up with a test address, confirm it, check the emails read as above and their links aren't rewritten through a tracking address, then leave the list.

Mailchimp's sign-up page may show a reCAPTCHA check, which loads Google's script on Mailchimp's page, not on storystage.org. That's outside the site's own no-cookie promise, but if Mailchimp lets you switch it off, do so unless spam sign-ups become a problem.
