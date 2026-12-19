CREATE TABLE public.login_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace text NOT NULL DEFAULT 'hackathon-demo',
  email text NOT NULL UNIQUE,
  password_hash text NOT NULL,
  caregiver_profile_id uuid UNIQUE REFERENCES public.care_profiles(id) ON DELETE CASCADE,
  staff_id uuid UNIQUE REFERENCES public.clinical_staff(id) ON DELETE CASCADE,
  demo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT login_accounts_one_owner CHECK ((caregiver_profile_id IS NOT NULL) <> (staff_id IS NOT NULL)),
  CONSTRAINT login_accounts_email_lower CHECK (email = lower(email))
);
GRANT ALL ON public.login_accounts TO service_role;
ALTER TABLE public.login_accounts ENABLE ROW LEVEL SECURITY;

CREATE TABLE public.rate_limits (
  key text PRIMARY KEY,
  count integer NOT NULL DEFAULT 0,
  window_start timestamptz NOT NULL DEFAULT now(),
  blocked_until timestamptz
);
GRANT ALL ON public.rate_limits TO service_role;
ALTER TABLE public.rate_limits ENABLE ROW LEVEL SECURITY;

-- Counts one request against a key and returns how many seconds the caller must wait (0 = allowed).
-- A cost of 0 only checks whether the key is currently paused.
CREATE OR REPLACE FUNCTION public.hit_rate_limit(p_key text, p_limit integer, p_window integer, p_block integer, p_cost integer DEFAULT 1)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE r public.rate_limits;
BEGIN
  INSERT INTO public.rate_limits AS t (key, count, window_start) VALUES (p_key, p_cost, now())
  ON CONFLICT (key) DO UPDATE SET
    count = CASE WHEN t.window_start < now() - make_interval(secs => p_window) THEN p_cost ELSE t.count + p_cost END,
    window_start = CASE WHEN t.window_start < now() - make_interval(secs => p_window) THEN now() ELSE t.window_start END
  RETURNING * INTO r;
  IF r.blocked_until IS NOT NULL AND r.blocked_until > now() THEN
    RETURN GREATEST(1, ceil(extract(epoch FROM r.blocked_until - now()))::integer);
  END IF;
  IF r.count > p_limit THEN
    UPDATE public.rate_limits SET blocked_until = now() + make_interval(secs => p_block), count = 0, window_start = now() WHERE key = p_key;
    RETURN p_block;
  END IF;
  IF random() < 0.01 THEN DELETE FROM public.rate_limits WHERE window_start < now() - interval '1 day'; END IF;
  RETURN 0;
END $$;
REVOKE ALL ON FUNCTION public.hit_rate_limit(text, integer, integer, integer, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.hit_rate_limit(text, integer, integer, integer, integer) TO service_role;

INSERT INTO public.login_accounts (email, password_hash, caregiver_profile_id, staff_id) VALUES
('anjali@nayuva.health','pbkdf2-sha256$100000$C4aA4dxIN+LEYC1Kh2cS8A==$1gsBhklsy15cUhb3ITcLG86E3ZhCC5Q5cw5rT1acXS0=','55555555-5555-4555-8555-555555555555',null),
('ayesha@nayuva.health','pbkdf2-sha256$100000$xMewEaX8xyGsW1mjZzGrfQ==$y+agojTsxGDDO5TypFkluvvyAcuCVOzJjUYxp17q264=','99999999-9999-4999-8999-999999999999',null),
('farah@nayuva.health','pbkdf2-sha256$100000$uWBC1x4+DT6JpY/8CeaUCA==$KE2DHD4vzo7RPpFWXJMzWhIR4v6VbP+l27EGBg0D8ps=','66666666-6666-4666-8666-666666666666',null),
('kiran@nayuva.health','pbkdf2-sha256$100000$xAu3KCv9LvVnh+NTz93C7A==$dR7YpafVFJzVsw8h7MK2T0UQ2+tsHDTF9t5TA67AQ+U=','cccccccc-cccc-4ccc-8ccc-cccccccccccc',null),
('lakshmi@nayuva.health','pbkdf2-sha256$100000$7FLP2svyZI/HQRqHABX2Xw==$p7AmrZNPfilPnsOxuU/WcOJKb5RVxcqMU4fD4BQgN4Y=','33333333-3333-4333-8333-333333333333',null),
('meera@nayuva.health','pbkdf2-sha256$100000$+Y2UcP1r3Ei774/PvIsIgQ==$a0qPQhzItvWUkteYj9hZL4uGw5r/Y9M4lK/7YhkOAZc=','11111111-1111-4111-8111-111111111111',null),
('neha@nayuva.health','pbkdf2-sha256$100000$3mBD8zZ8BwTP9xA6o2l32A==$0k3wXaTfaBvmye7DBpNsOKLnghaqa5wAfJzLnlBJtDc=','88888888-8888-4888-8888-888888888888',null),
('pooja@nayuva.health','pbkdf2-sha256$100000$BJXb5jjrn4wLCPVUreTx2A==$iU70vbLEiyZaencekUaTNft7vU9cXJ63Sqy+SeSRJis=','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',null),
('priya@nayuva.health','pbkdf2-sha256$100000$QpBZ4VGpGYBCs1wuCshlsQ==$2MNnZQHS1Zm8Y8pTeI+nScU2EP05wv0R9GHClxRv+Os=','22222222-2222-4222-8222-222222222222',null),
('rohan@nayuva.health','pbkdf2-sha256$100000$sT9f2Bb7rhIcAEV4L14YyA==$d76tRloB8TWbh3LtkqeflZHLUFGmMATZD5LBkl63EdY=','77777777-7777-4777-8777-777777777777',null),
('sneha@nayuva.health','pbkdf2-sha256$100000$vVvXP+1rfMm8BDCozCsjyQ==$cCU1+JRrIh0bsAPVBYMQWX6t2gEvUUda/Kf5YFvruR4=','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',null),
('suresh@nayuva.health','pbkdf2-sha256$100000$oI5ZgbbAgCtnBhOCrUkf5g==$w+pKsFXavcjFZR5hDarJhot4a8JIW03GNT98CKpg9Lw=','44444444-4444-4444-8444-444444444444',null),
('admin@nayuva.health','pbkdf2-sha256$100000$ITiIzYYQHqOTdwSTPHn+iQ==$bFgjSTYXskzrV+kXoOe4eWnWtLSBMqJUqUiat6mu/yY=',null,'ad000000-0000-4000-8000-000000000001'),
('dr.ananya@nayuva.health','pbkdf2-sha256$100000$9TfZVHH5trNXThZ5/eJjdw==$ci0T91X3EuzWFQXj7r+wSmgSRu5TtDAZ+Z0t2OoG8WU=',null,'d0000000-0000-4000-8000-000000000001'),
('dr.kavya@nayuva.health','pbkdf2-sha256$100000$SOGDAI/ob9vBehNyYc2FMQ==$bA2w90lDMLyDVZ+nH48TqgM874bt+ByS1DyFFC1inrs=',null,'d0000000-0000-4000-8000-000000000003'),
('dr.rajesh@nayuva.health','pbkdf2-sha256$100000$XQe5UNgFSUoNNcBkxlvW3A==$kUNquFxlh1+u4HAU48RMnGKs76vVBqHTzn5MKi7t0Mw=',null,'d0000000-0000-4000-8000-000000000002'),
('kavita@nayuva.health','pbkdf2-sha256$100000$iSKKYIzhwPkn0TIUC5ftLQ==$D462dgKYr0Rd0PvzGM8+RSLnfIm3m1eGsDwMIOp7W4Q=',null,'a0000000-0000-4000-8000-000000000002'),
('shalini@nayuva.health','pbkdf2-sha256$100000$AMdSDcW15J/JPu40rJMvxg==$T2EBKqYTZRbkVvVh1aso+rYtLGU4mMw5YWT4MnNU0C4=',null,'a0000000-0000-4000-8000-000000000001'),
('sunita@nayuva.health','pbkdf2-sha256$100000$Mrt1Ds2X/qLDUqxgfNO4JQ==$Gxo8V3AwtAY6ZBnoGSeBF80J+O84t393cXkOZ3TFO3w=',null,'a0000000-0000-4000-8000-000000000003');