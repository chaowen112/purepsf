package api

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestRelativeValueProjection(t *testing.T) {
	input := []byte(`{"status":"ok","gap_pct":-4.9,"total":1,"matched":1,"direction":"below","private_rule":"never export","sales":[{"id":123,"psf":1200,"nearby_psf":1250,"gap_pct":-4.0,"rule":"never export"}]}`)
	v, err := decodeValue(input)
	if err != nil || v.Gap == nil || *v.Gap != -4.9 || len(v.Sales) != 1 {
		t.Fatalf("invalid result: %+v %v", v, err)
	}
	encoded, _ := json.Marshal(v)
	if strings.Contains(string(encoded), "never export") {
		t.Fatal("unexpected output")
	}
}
func TestRelativeValueNoFalseZero(t *testing.T) {
	for _, body := range []string{`{"status":"limited"}`, `{"status":"no_sales"}`, `{"status":"no_location"}`, `{"status":"unsupported"}`} {
		v, err := decodeValue([]byte(body))
		if err != nil || v.Gap != nil {
			t.Fatal(body, err)
		}
	}
	for _, bad := range []string{`null`, `{"status":"ok"}`, `{"status":"ok","gap_pct":4,"direction":"below","matched":4,"total":2}`, `{"status":"limited","gap_pct":0}`} {
		if _, err := decodeValue([]byte(bad)); err == nil {
			t.Fatal(bad)
		}
	}
}
