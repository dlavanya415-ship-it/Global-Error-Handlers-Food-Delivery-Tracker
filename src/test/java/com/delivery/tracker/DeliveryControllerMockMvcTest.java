package com.delivery.tracker;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.patch;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class DeliveryControllerMockMvcTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void propagatesValidCorrelationIdAndTimingHeader() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries")
                        .param("page", "0")
                        .param("size", "10")
                        .header("X-Correlation-ID", "trace-abc-123"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Correlation-ID", "trace-abc-123"))
                .andExpect(header().exists("X-Execution-Time-Ms"))
                .andExpect(jsonPath("$.correlationId", is("trace-abc-123")))
                .andExpect(jsonPath("$.totalElements", is(35000)))
                .andExpect(jsonPath("$.content", hasSize(10)))
                .andExpect(jsonPath("$.timing.durationNanos", greaterThan(0)));
    }

    @Test
    void replacesUnsafeCorrelationIdHeader() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries/DLV-00001")
                        .header("X-Correlation-ID", "bad value with spaces"))
                .andExpect(status().isOk())
                .andExpect(header().string("X-Correlation-ID", startsWith("req-")));
    }

    @Test
    void rejectsOversizedQueryString() throws Exception {
        String tooLong = "x".repeat(121);
        mockMvc.perform(get("/api/v1/deliveries").param("q", tooLong))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("QUERY_TOO_LONG")))
                .andExpect(jsonPath("$.fieldErrors[0].field", is("q")));
    }

    @Test
    void rejectsWrongTypeForNumericPaginationParam() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries").param("page", "not-a-number"))
                .andExpect(status().isBadRequest())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("TYPE_MISMATCH")))
                .andExpect(jsonPath("$.fieldErrors[0].field", is("page")));
    }

    @Test
    void rejectsOutOfBoundsPageSizeAndInvertedAmountRange() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries").param("size", "999"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("INVALID_PAGE_BOUNDS")));

        mockMvc.perform(get("/api/v1/deliveries")
                        .param("minAmount", "200")
                        .param("maxAmount", "50"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("INVALID_FILTER_RANGE")));
    }

    @Test
    void rejectsStrictOutOfRangePageIndex() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries")
                        .param("page", "4000")
                        .param("size", "50")
                        .param("strictBounds", "true"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("INVALID_PAGE_BOUNDS")));
    }

    @Test
    void returnsNotFoundEnvelopeForUnknownDeliveryId() throws Exception {
        mockMvc.perform(get("/api/v1/deliveries/DLV-99999"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("DELIVERY_NOT_FOUND")))
                .andExpect(jsonPath("$.status", is(404)))
                .andExpect(jsonPath("$.correlationId", startsWith("req-")));
    }

    @Test
    void rejectsNullFieldsAndMalformedJsonOnCreate() throws Exception {
        mockMvc.perform(post("/api/v1/deliveries")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"customerName\": null, \"totalAmount\": -5}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("VALIDATION_FAILED")))
                .andExpect(jsonPath("$.fieldErrors").isArray());

        mockMvc.perform(post("/api/v1/deliveries")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{invalid-json"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("MALFORMED_REQUEST_BODY")));
    }

    @Test
    void rejectsInvalidStatusTransitionAndNeverLeaksSqlDetails() throws Exception {
        mockMvc.perform(patch("/api/v1/deliveries/DLV-00001/status")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"status\": \"UNKNOWN_STATE\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.errorCode", is("MALFORMED_REQUEST_BODY")));

        mockMvc.perform(get("/api/v1/diagnostics/simulate-sql-error"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("DATA_STORE_ERROR")))
                .andExpect(content().string(not(containsString("PSQLException"))))
                .andExpect(content().string(not(containsString("delivery_orders_secret"))))
                .andExpect(content().string(not(containsString("fk_cust_pwd_hash"))))
                .andExpect(content().string(not(containsString("at com.delivery"))));
    }
}
