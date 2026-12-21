package com.delivery.tracker;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.MockMvc;

import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.is;
import static org.hamcrest.Matchers.not;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest
@AutoConfigureMockMvc
class GlobalExceptionHandlerTest {

    @Autowired
    private MockMvc mockMvc;

    @Test
    void budgetExceededProducesServiceUnavailableEnvelope() throws Exception {
        mockMvc.perform(get("/api/v1/diagnostics/simulate-budget-exceeded")
                        .header("X-Correlation-ID", "bench-check-01"))
                .andExpect(status().isServiceUnavailable())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("PERFORMANCE_BUDGET_EXCEEDED")))
                .andExpect(jsonPath("$.correlationId", is("bench-check-01")))
                .andExpect(jsonPath("$.type", containsString("performance-budget-exceeded")));
    }

    @Test
    void unexpectedExceptionHidesInternalClassAndLineNumbers() throws Exception {
        mockMvc.perform(get("/api/v1/diagnostics/simulate-unexpected-error"))
                .andExpect(status().isInternalServerError())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("INTERNAL_ERROR")))
                .andExpect(content().string(not(containsString("PoolWorker"))))
                .andExpect(content().string(not(containsString("IllegalStateException"))))
                .andExpect(content().string(not(containsString("stackTrace"))));
    }

    @Test
    void unmappedEndpointReturnsConsistentRfc7807NotFound() throws Exception {
        mockMvc.perform(get("/api/v1/does-not-exist"))
                .andExpect(status().isNotFound())
                .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
                .andExpect(jsonPath("$.errorCode", is("RESOURCE_NOT_FOUND")));
    }
}
